import {
  getRedirectResult,
  GoogleAuthProvider,
  setPersistence,
  signInWithRedirect,
  browserLocalPersistence,
  browserSessionPersistence,
} from "firebase/auth";
import { auth } from "./firebase";

const SOURCE_KEY = "sincronismo-google-redirect-source";
const SOURCE_QUERY_KEY = "googleRedirect";
let redirectResultPromise = null;

function obterFonteRedirect() {
  return window.sessionStorage.getItem(SOURCE_KEY)
    || new URLSearchParams(window.location.search).get(SOURCE_QUERY_KEY);
}

function limparFonteRedirect() {
  window.sessionStorage.removeItem(SOURCE_KEY);
  const url = new URL(window.location.href);
  url.searchParams.delete(SOURCE_QUERY_KEY);
  window.history.replaceState(
    window.history.state,
    "",
    `${url.pathname}${url.search}${url.hash}`
  );
}

export function temGoogleRedirectPendente(source) {
  return obterFonteRedirect() === source;
}

export async function iniciarGoogleRedirect(
  source,
  manterConectado = true,
  redirectPath = null
) {
  window.sessionStorage.setItem(SOURCE_KEY, source);
  if (redirectPath) {
    window.history.replaceState({}, "", redirectPath);
  }
  const redirectUrl = new URL(window.location.href);
  redirectUrl.searchParams.set(SOURCE_QUERY_KEY, source);
  window.history.replaceState(
    window.history.state,
    "",
    `${redirectUrl.pathname}${redirectUrl.search}${redirectUrl.hash}`
  );
  try {
    await setPersistence(
      auth,
      manterConectado ? browserLocalPersistence : browserSessionPersistence
    );
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    await signInWithRedirect(auth, provider);
  } catch (error) {
    limparFonteRedirect();
    throw error;
  }
}

export async function obterResultadoGoogleRedirect() {
  if (!redirectResultPromise) {
    const source = obterFonteRedirect();
    redirectResultPromise = (async () => {
      try {
        const result = await getRedirectResult(auth);
        if (!result) {
          limparFonteRedirect();
          return source ? { source, result: null } : null;
        }
        limparFonteRedirect();
        return { source, result };
      } catch (error) {
        limparFonteRedirect();
        return { source, error };
      }
    })();
  }

  return redirectResultPromise;
}
