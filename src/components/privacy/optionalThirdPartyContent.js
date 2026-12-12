import { useEffect, useState } from "react";

export const CONTENT_CONSENT_KEY = "sincronismo-cookie-consent-v2";
export const CONTENT_CONSENT_EVENT = "sincronismo-content-consent-change";

export function hasOptionalThirdPartyContentConsent() {
  try {
    return window.localStorage.getItem(CONTENT_CONSENT_KEY) === "accepted";
  } catch (error) {
    console.warn("Não foi possível ler a preferência de conteúdo externo:", error);
    return false;
  }
}

export function solicitarNovaEscolhaConteudoExterno() {
  let removido = true;
  try {
    window.localStorage.removeItem(CONTENT_CONSENT_KEY);
  } catch (error) {
    console.warn("Não foi possível remover a preferência de conteúdo externo:", error);
    removido = false;
  }
  window.dispatchEvent(new Event(CONTENT_CONSENT_EVENT));
  return removido;
}

export function useOptionalThirdPartyContentConsent() {
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    const update = () => setAllowed(hasOptionalThirdPartyContentConsent());
    window.addEventListener(CONTENT_CONSENT_EVENT, update);
    update();
    return () => window.removeEventListener(CONTENT_CONSENT_EVENT, update);
  }, []);

  return allowed;
}
