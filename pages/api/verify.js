// ============================================================================
// POST /api/verify — 入場前一次性 Cloudflare Turnstile 驗證
//   驗證通過後簽發 6 小時效期的 HMAC 驗證通行憑證（HttpOnly Cookie + 回傳憑證），
//   讓觀眾進入主畫面後全程無需再跳出 Cloudflare 人機驗證 UI。
// ============================================================================

import {
  buildPassCookieHeader,
  createVerificationPass,
  getClientIp,
  isOriginAllowed,
  verifyTurnstileWithCloudflare,
} from "@/lib/turnstileAuth";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "Method Not Allowed" });
  }

  if (!isOriginAllowed(req)) {
    return res.status(403).json({ ok: false, error: "Forbidden origin" });
  }

  const turnstileToken = req.body?.turnstileToken;
  const ip = getClientIp(req);
  const check = await verifyTurnstileWithCloudflare(turnstileToken, ip);
  if (!check.ok) {
    return res.status(403).json({ ok: false, error: check.error });
  }

  const passToken = createVerificationPass();
  if (!passToken) {
    return res.status(503).json({
      ok: false,
      error: "伺服器尚未設定安全驗證簽章密鑰",
    });
  }

  res.setHeader("Set-Cookie", buildPassCookieHeader(req, passToken));
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({ ok: true, passToken });
}
