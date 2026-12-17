import crypto from "crypto";

export const TURNSTILE_PASS_COOKIE_NAME = "900mhz_turnstile_pass";
export const TURNSTILE_PASS_TTL_MS = 6 * 60 * 60 * 1000; // 6 小時有效期（單次入場驗證後，整個互動期間無需再跳出人機驗證）

export function getClientIp(req) {
  const cfIp = req.headers["cf-connecting-ip"];
  if (typeof cfIp === "string" && cfIp.trim()) return cfIp.trim();
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) return xff.split(",")[0].trim();
  return req.socket?.remoteAddress || "unknown";
}

export function isOriginAllowed(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // 同源或伺服器端呼叫

  const host = req.headers.host;
  try {
    const parsedOrigin = new URL(origin);
    if (host && parsedOrigin.host === host) return true;
  } catch {
    return false;
  }

  const allowedList = (process.env.ALLOWED_WEB_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return allowedList.includes(origin);
}

function getSigningKey() {
  const rawSecret = (
    process.env.TURNSTILE_SECRET_KEY ||
    process.env.INTERNAL_API_SECRET ||
    ""
  ).trim();
  if (!rawSecret) {
    if (process.env.NODE_ENV === "production") return null;
    return crypto
      .createHash("sha256")
      .update("900mhz-dev-turnstile-pass-key")
      .digest();
  }
  return crypto
    .createHash("sha256")
    .update(`900mhz-turnstile-pass:${rawSecret}`)
    .digest();
}

export function createVerificationPass() {
  const key = getSigningKey();
  if (!key) return null;

  const now = Date.now();
  const payload = {
    iat: now,
    exp: now + TURNSTILE_PASS_TTL_MS,
    nonce: crypto.randomBytes(12).toString("base64url"),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sigB64 = crypto
    .createHmac("sha256", key)
    .update(payloadB64)
    .digest("base64url");

  return `${payloadB64}.${sigB64}`;
}

export function verifyVerificationPass(passToken) {
  if (!passToken || typeof passToken !== "string") return false;
  const key = getSigningKey();
  if (!key) return false;

  const parts = passToken.split(".");
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return false;

  const expectedSigB64 = crypto
    .createHmac("sha256", key)
    .update(payloadB64)
    .digest("base64url");

  const sigBuf = Buffer.from(sigB64, "utf8");
  const expectedBuf = Buffer.from(expectedSigB64, "utf8");
  if (sigBuf.length !== expectedBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return false;

  try {
    const payload = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    );
    if (typeof payload?.exp !== "number" || payload.exp <= Date.now()) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function parseCookie(cookieHeader, name) {
  if (!cookieHeader || typeof cookieHeader !== "string") return "";
  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const eqIndex = pair.indexOf("=");
    if (eqIndex === -1) continue;
    const key = pair.slice(0, eqIndex).trim();
    if (key === name) {
      return decodeURIComponent(pair.slice(eqIndex + 1).trim());
    }
  }
  return "";
}

export function getVerificationPassFromRequest(req) {
  const cookieToken = parseCookie(
    req.headers?.cookie,
    TURNSTILE_PASS_COOKIE_NAME
  );
  if (cookieToken) return cookieToken;
  if (typeof req.body?.verificationPass === "string") {
    return req.body.verificationPass.trim();
  }
  return "";
}

export function buildPassCookieHeader(req, passToken) {
  const maxAgeSec = Math.floor(TURNSTILE_PASS_TTL_MS / 1000);
  const proto = req.headers?.["x-forwarded-proto"];
  const isSecure =
    process.env.NODE_ENV === "production" || proto === "https";
  const parts = [
    `${TURNSTILE_PASS_COOKIE_NAME}=${encodeURIComponent(passToken)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSec}`,
  ];
  if (isSecure) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export async function verifyTurnstileWithCloudflare(token, ip) {
  const secretKey = (process.env.TURNSTILE_SECRET_KEY || "").trim();

  if (!secretKey) {
    if (process.env.NODE_ENV === "production") {
      return { ok: false, error: "伺服器尚未設定 Cloudflare Turnstile 密鑰" };
    }
    console.warn("[turnstile] TURNSTILE_SECRET_KEY 未設定（開發模式略過驗證）");
    return { ok: true };
  }

  if (!token || typeof token !== "string") {
    return { ok: false, error: "人機驗證失敗，請重新驗證後再試" };
  }

  const body = new URLSearchParams();
  body.append("secret", secretKey);
  body.append("response", token);
  if (ip && ip !== "unknown") {
    body.append("remoteip", ip);
  }

  const verifyRes = await fetch(
    "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    }
  );

  const result = await verifyRes.json().catch(() => ({}));
  if (!verifyRes.ok || !result.success) {
    console.warn(
      "[turnstile] Cloudflare verification failed:",
      result["error-codes"]
    );
    return { ok: false, error: "安全驗證未通過，請重試" };
  }

  return { ok: true };
}
