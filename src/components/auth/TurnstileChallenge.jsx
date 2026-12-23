import { useEffect, useRef, useState } from "react";

let scriptPromise;

function carregarTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve, reject) => {
    const existente = document.querySelector('script[data-turnstile-script="true"]');
    const script = existente || document.createElement("script");
    let timeoutId;
    const falha = () => {
      window.clearTimeout(timeoutId);
      scriptPromise = null;
      reject(new Error("Não foi possível carregar a verificação Cloudflare."));
    };
    timeoutId = window.setTimeout(falha, 12000);
    script.addEventListener("error", falha, { once: true });
    script.addEventListener("load", () => {
      window.clearTimeout(timeoutId);
      if (window.turnstile) {
        scriptPromise = Promise.resolve(window.turnstile);
        resolve(window.turnstile);
      } else {
        falha();
      }
    }, { once: true });
    if (!existente) {
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.defer = true;
      script.dataset.turnstileScript = "true";
      document.head.appendChild(script);
    }
  });
  return scriptPromise;
}

export default function TurnstileChallenge({ onToken, resetKey = 0, compact = false }) {
  const containerRef = useRef(null);
  const widgetIdRef = useRef(null);
  const onTokenRef = useRef(onToken);
  const [loadError, setLoadError] = useState("");
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;

  useEffect(() => { onTokenRef.current = onToken; }, [onToken]);

  useEffect(() => {
    let active = true;
    if (!siteKey) {
      setLoadError("A verificação de segurança não está configurada neste ambiente.");
      onTokenRef.current?.("");
      return undefined;
    }
    setLoadError("");
    onTokenRef.current?.("");
    carregarTurnstile().then((turnstile) => {
      if (!active || !containerRef.current) return;
      widgetIdRef.current = turnstile.render(containerRef.current, {
        sitekey: siteKey,
        action: "auth",
        size: "normal",
        theme: "light",
        callback: (token) => onTokenRef.current?.(token),
        "expired-callback": () => {
          onTokenRef.current?.("");
          if (widgetIdRef.current !== null) turnstile.reset(widgetIdRef.current);
        },
        "timeout-callback": () => {
          onTokenRef.current?.("");
          if (widgetIdRef.current !== null) turnstile.reset(widgetIdRef.current);
        },
        "error-callback": () => {
          onTokenRef.current?.("");
          setLoadError("A verificação apresentou um erro. Tente novamente.");
          return true;
        },
      });
    }).catch(() => {
      if (!active) return;
      setLoadError("Não foi possível carregar a verificação Cloudflare. Confira sua conexão e tente novamente.");
      onTokenRef.current?.("");
    });

    return () => {
      active = false;
      if (widgetIdRef.current !== null && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, resetKey]);

  return <div className={`${compact ? "my-2" : "my-5"} w-full max-w-[300px]`}>
    {siteKey && <div ref={containerRef} className="min-h-[65px] w-full" />}
    {loadError && <p role="alert" className="mt-2 text-xs font-semibold text-rose-700">{loadError}</p>}
  </div>;
}
