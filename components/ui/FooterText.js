import { useEffect, useRef } from "react";

const CONTROL_PANEL_URL = "https://900mhz-server.nosidehere.space";
const REQUIRED_TAPS = 5;
const TAP_RESET_MS = 2500;

export default function FooterText({ isDarkMode, hudOpacity = 1 }) {
  const tapCountRef = useRef(0);
  const resetTimerRef = useRef(null);
  const isHidden = hudOpacity <= 0.01;

  useEffect(() => {
    return () => {
      if (resetTimerRef.current) {
        clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  const handleSecretTap = () => {
    if (isHidden) return;

    tapCountRef.current += 1;
    if (resetTimerRef.current) {
      clearTimeout(resetTimerRef.current);
    }

    if (tapCountRef.current >= REQUIRED_TAPS) {
      tapCountRef.current = 0;
      resetTimerRef.current = null;
      window.location.href = CONTROL_PANEL_URL;
      return;
    }

    resetTimerRef.current = setTimeout(() => {
      tapCountRef.current = 0;
      resetTimerRef.current = null;
    }, TAP_RESET_MS);
  };

  return (
    <footer
      style={{ opacity: hudOpacity }}
      className={`fixed bottom-1.5 left-1/2 -translate-x-1/2 z-30 select-none ${
        isHidden ? "pointer-events-none" : "pointer-events-auto"
      }`}
      aria-hidden={isHidden}
    >
      <button
        type="button"
        onClick={handleSecretTap}
        disabled={isHidden}
        className={`touch-manipulation bg-transparent border-0 px-3 py-1 font-sans text-xs font-light tracking-wider transition-colors duration-300 ${
          isDarkMode ? "text-zinc-500" : "text-zinc-400"
        }`}
      >
        @No Side Here
      </button>
    </footer>
  );
}
