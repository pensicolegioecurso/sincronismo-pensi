import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

export const BottomSheetCloseContext = createContext(null);
let bottomSheetsAtivos = 0;
let overflowOriginalDoBody = "";

export function useBottomSheetClose(fallback) {
  return useContext(BottomSheetCloseContext) || fallback;
}

export function useBottomSheet(onClose, duration = 280, active = true) {
  const [closing, setClosing] = useState(false);
  const timer = useRef(null);

  const close = useCallback(() => {
    if (closing) return;
    setClosing(true);
    timer.current = window.setTimeout(() => onClose?.(), duration);
  }, [closing, duration, onClose]);

  useEffect(() => {
    if (active) setClosing(false);
  }, [active]);

  useEffect(() => {
    if (!active || typeof document === "undefined") return undefined;
    if (bottomSheetsAtivos === 0) overflowOriginalDoBody = document.body.style.overflow;
    bottomSheetsAtivos += 1;
    document.body.style.overflow = "hidden";
    return () => {
      bottomSheetsAtivos = Math.max(0, bottomSheetsAtivos - 1);
      if (bottomSheetsAtivos === 0) document.body.style.overflow = overflowOriginalDoBody;
    };
  }, [active]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return { closing, close };
}
