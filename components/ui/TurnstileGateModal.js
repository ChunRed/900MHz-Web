import { useCallback, useEffect, useRef, useState } from "react";
import Script from "next/script";

const VERIFIED_HOLD_MS = 450;
const CLOSE_FADE_MS = 450;

export default function TurnstileGateModal({ siteKey, onVerified }) {
  const containerRef = useRef(null);
  const widgetIdRef = useRef(null);
  const isMountedRef = useRef(true);
  const isVerifyingRef = useRef(false);
  const hasVerifiedRef = useRef(false);
  const fadeTimerRef = useRef(null);
  const closeTimerRef = useRef(null);

  const [status, setStatus] = useState("loading"); // "loading" | "ready" | "verifying" | "verified" | "error"
  const [errorMessage, setErrorMessage] = useState("");
  const [isClosing, setIsClosing] = useState(false);

  const verifyTokenOnServer = useCallback(
    async (token) => {
      if (hasVerifiedRef.current || isVerifyingRef.current) return;
      isVerifyingRef.current = true;
      setStatus("verifying");
      setErrorMessage("");

      try {
        const res = await fetch("/api/verify", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ turnstileToken: token }),
        });
        const data = await res.json().catch(() => ({}));
        if (!isMountedRef.current) return;

        if (!res.ok || !data.ok) {
          isVerifyingRef.current = false;
          setStatus("error");
          setErrorMessage(data.error || "安全驗證未通過，請點擊下方按鈕重試");
          return;
        }

        hasVerifiedRef.current = true;
        setStatus("verified");

        fadeTimerRef.current = setTimeout(() => {
          if (!isMountedRef.current) return;
          setIsClosing(true);
          closeTimerRef.current = setTimeout(() => {
            if (!isMountedRef.current) return;
            onVerified?.(data.passToken || "");
          }, CLOSE_FADE_MS);
        }, VERIFIED_HOLD_MS);
      } catch {
        if (!isMountedRef.current) return;
        isVerifyingRef.current = false;
        setStatus("error");
        setErrorMessage("驗證連線異常，請確認網路後重試");
      }
    },
    [onVerified]
  );

  const renderWidget = useCallback(() => {
    if (
      !siteKey ||
      typeof window === "undefined" ||
      !window.turnstile ||
      !containerRef.current ||
      widgetIdRef.current !== null ||
      hasVerifiedRef.current
    ) {
      return;
    }

    setStatus("ready");
    setErrorMessage("");

    widgetIdRef.current = window.turnstile.render(containerRef.current, {
      sitekey: siteKey,
      theme: "dark",
      appearance: "always",
      execution: "render",
      retry: "auto",
      "refresh-expired": "auto",
      callback: (token) => {
        verifyTokenOnServer(token);
      },
      "error-callback": (errorCode) => {
        if (hasVerifiedRef.current || !isMountedRef.current) return false;
        console.warn("[TurnstileGate] error-callback:", errorCode);
        isVerifyingRef.current = false;
        setStatus("error");
        setErrorMessage(
          `安全驗證失敗（代碼 ${errorCode || "unknown"}），請點擊重試`
        );
        return true;
      },
      "timeout-callback": () => {
        if (hasVerifiedRef.current || !isMountedRef.current) return;
        isVerifyingRef.current = false;
        setStatus("error");
        setErrorMessage("安全驗證逾時，請點擊重試");
      },
      "expired-callback": () => {
        if (hasVerifiedRef.current || isVerifyingRef.current || !isMountedRef.current) {
          return;
        }
        setStatus("ready");
        setErrorMessage("");
      },
    });
  }, [siteKey, verifyTokenOnServer]);

  useEffect(() => {
    isMountedRef.current = true;
    const initTimer = setTimeout(() => {
      if (isMountedRef.current) {
        renderWidget();
      }
    }, 0);

    return () => {
      isMountedRef.current = false;
      clearTimeout(initTimer);
      if (fadeTimerRef.current) {
        clearTimeout(fadeTimerRef.current);
      }
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
      }
      if (
        typeof window !== "undefined" &&
        window.turnstile &&
        widgetIdRef.current !== null
      ) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // 忽略移除異常
        }
        widgetIdRef.current = null;
      }
    };
  }, [renderWidget]);

  const handleRetry = () => {
    if (hasVerifiedRef.current || isVerifyingRef.current) return;
    setStatus("ready");
    setErrorMessage("");

    if (typeof window === "undefined" || !window.turnstile) {
      setStatus("error");
      setErrorMessage("驗證元件尚未載入完成，請重新整理頁面");
      return;
    }

    if (widgetIdRef.current !== null) {
      try {
        window.turnstile.reset(widgetIdRef.current);
        return;
      } catch {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // 忽略移除異常
        }
        widgetIdRef.current = null;
      }
    }

    renderWidget();
  };

  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
        onLoad={renderWidget}
        onError={() => {
          if (!isMountedRef.current || hasVerifiedRef.current) return;
          setStatus("error");
          setErrorMessage("無法載入 Cloudflare 驗證元件，請重新整理頁面");
        }}
      />
      <div
        className={`fixed inset-0 z-[60] flex flex-col items-center justify-center bg-black px-2.5 sm:px-6 text-zinc-100 select-none transition-opacity duration-450 ease-out ${
          isClosing ? "pointer-events-none opacity-0" : "opacity-100"
        }`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="turnstile-gate-title"
      >
        {/* 頂部作品名稱 */}
        <div className="mb-8 font-sans text-3xl font-extralight tracking-[0.25em] text-zinc-200">
          900MHz
        </div>

        {/* 工程遙測風格人機驗證卡片 */}
        <div
          className={`relative w-full max-w-md border border-zinc-700 bg-zinc-950/95 px-3 py-5 sm:p-6 shadow-2xl transition-transform duration-450 ease-out ${
            isClosing ? "scale-95" : "scale-100"
          }`}
        >
          {/* 四角粗線 L 型科技轉角裝飾 */}
          <span className="pointer-events-none absolute -top-0.5 -left-0.5 h-3 w-3 border-t-2 border-l-2 border-[#dddddd]" />
          <span className="pointer-events-none absolute -top-0.5 -right-0.5 h-3 w-3 border-t-2 border-r-2 border-[#dddddd]" />
          <span className="pointer-events-none absolute -bottom-0.5 -left-0.5 h-3 w-3 border-b-2 border-l-2 border-[#dddddd]" />
          <span className="pointer-events-none absolute -bottom-0.5 -right-0.5 h-3 w-3 border-b-2 border-r-2 border-[#dddddd]" />

          {/* 標題列 */}
          <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
            <div className="flex items-center gap-2">
              <span className="border border-[#dddddd] bg-[#dddddd] px-1.5 py-0.5 font-mono text-[10px] font-bold text-zinc-900">
                SEC // 00
              </span>
              <h1
                id="turnstile-gate-title"
                className="font-mono text-sm font-semibold tracking-wider text-white"
              >
                人機安全驗證
              </h1>
            </div>
            <span className="font-mono text-[10px] tracking-widest text-zinc-500">
              VERIFY-GATE
            </span>
          </div>

          {/* 內容區 */}
          <div className="mt-4 flex flex-col items-center border border-dashed border-zinc-700 bg-black/80 px-1.5 py-5 sm:px-4 text-center">
            <p className="font-mono text-xs tracking-wider text-[#dddddd]">
              請完成安全驗證以進入互動介面
            </p>
            <p className="mt-1 font-mono text-[10px] uppercase tracking-widest text-zinc-500">
              VERIFY YOU ARE HUMAN TO CONTINUE
            </p>

            {/* Cloudflare Turnstile 掛載容器 */}
            <div className="mt-4 flex min-h-[65px] w-full items-center justify-center overflow-x-auto">
              <div ref={containerRef} />
            </div>

            {/* 狀態提示 */}
            <p
              className={`mt-3 font-mono text-[11px] tracking-wider ${
                status === "verified"
                  ? "text-[#ffe196]"
                  : status === "error"
                  ? "text-red-400"
                  : "text-zinc-400"
              }`}
              aria-live="polite"
            >
              {status === "loading" && "正在載入安全驗證..."}
              {status === "ready" && "完成後將自動進入作品頁面"}
              {status === "verifying" && "驗證確認中..."}
              {status === "verified" && "驗證通過，正在進入介面..."}
              {status === "error" && (errorMessage || "安全驗證失敗，請重試")}
            </p>

            {/* 失敗重試按鈕 */}
            {status === "error" && (
              <div className="mt-4 flex justify-center">
                <button
                  type="button"
                  onClick={handleRetry}
                  className="flex cursor-pointer items-stretch overflow-hidden border border-[#dddddd] bg-[#dddddd] text-zinc-900 transition-transform hover:bg-white active:scale-95"
                >
                  <span className="flex items-center justify-center border-r border-zinc-400 bg-zinc-900 px-2.5 font-mono text-[10px] font-bold text-[#dddddd]">
                    ↻
                  </span>
                  <span className="px-5 py-1.5 font-mono text-xs font-semibold tracking-wider">
                    重新驗證
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* 底部署名 */}
        <p className="mt-8 font-sans text-xs font-light tracking-wider text-zinc-500">
          @No Side Here
        </p>
      </div>
    </>
  );
}
