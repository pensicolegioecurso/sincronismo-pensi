import { useEffect, useState } from "react";
import { Cookie } from "lucide-react";
import { CONTENT_CONSENT_EVENT, CONTENT_CONSENT_KEY } from "./optionalThirdPartyContent";
import "./CookieConsent.css";

function jaAceitouCookies() {
  try {
    return ["accepted", "rejected"].includes(window.localStorage.getItem(CONTENT_CONSENT_KEY));
  } catch (error) {
    console.warn("Não foi possível ler a preferência de cookies:", error);
    return false;
  }
}

export default function CookieConsent() {
  const [open, setOpen] = useState(() => !jaAceitouCookies());
  const [storageError, setStorageError] = useState("");

  useEffect(() => {
    const reabrir = () => {
      if (!jaAceitouCookies()) {
        setStorageError("");
        setOpen(true);
      }
    };
    window.addEventListener(CONTENT_CONSENT_EVENT, reabrir);
    return () => window.removeEventListener(CONTENT_CONSENT_EVENT, reabrir);
  }, []);

  const negarCookies = () => {
    setStorageError("");
    try {
      window.localStorage.setItem(CONTENT_CONSENT_KEY, "rejected");
      window.dispatchEvent(new Event(CONTENT_CONSENT_EVENT));
    } catch (error) {
      console.warn("Não foi possível salvar a preferência de cookies:", error);
    }
    setOpen(false);
  };

  const permitirCookies = () => {
    try {
      window.localStorage.setItem(CONTENT_CONSENT_KEY, "accepted");
      window.dispatchEvent(new Event(CONTENT_CONSENT_EVENT));
      setStorageError("");
      setOpen(false);
    } catch (error) {
      console.error("Não foi possível salvar a preferência de cookies:", error);
      setStorageError("Não foi possível salvar sua escolha neste navegador.");
    }
  };

  if (!open) return null;

  return (
    <aside className="cookie-consent-banner" aria-label="Preferência de conteúdo externo">
      <div className="cookie-consent-inner">
        <Cookie className="cookie-consent-icon" size={19} aria-hidden="true" />
        <div className="cookie-consent-copy">
          <p>
            <span className="cookie-copy-wide">
              Imagens decorativas externas só são carregadas se você permitir. Não usamos rastreadores de publicidade ou análise; o Turnstile é usado apenas em verificações de segurança.
            </span>
            <span className="cookie-copy-compact">
              Permitir imagens externas opcionais?
            </span>
          </p>
          {storageError && (
            <p className="cookie-storage-error" role="alert">
              {storageError}
            </p>
          )}
        </div>
        <div className="cookie-consent-actions">
          <button
            type="button"
            className="cookie-button cookie-button-deny"
            onClick={negarCookies}
          >
            Não permitir
          </button>
          <button
            type="button"
            className="cookie-button cookie-button-allow"
            onClick={permitirCookies}
          >
            Permitir
          </button>
        </div>
      </div>
    </aside>
  );
}
