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
let redirectResultPromise = null;

export function temGoogleRedirectPendente(source) {
  return window.sessionStorage.getItem(SOURCE_KEY) === source;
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
  try {
    await setPersistence(
      auth,
      manterConectado ? browserLocalPersistence : browserSessionPersistence
    );
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    await signInWithRedirect(auth, provider);
  } catch (error) {
    window.sessionStorage.removeItem(SOURCE_KEY);
    throw error;
  }
}

export async function obterResultadoGoogleRedirect() {
  if (!redirectResultPromise) {
    const source = window.sessionStorage.getItem(SOURCE_KEY);
    redirectResultPromise = (async () => {
      try {
        const result = await getRedirectResult(auth);
        if (!result) {
          window.sessionStorage.removeItem(SOURCE_KEY);
          return source ? { source, result: null } : null;
        }
        window.sessionStorage.removeItem(SOURCE_KEY);
        return { source, result };
      } catch (error) {
        window.sessionStorage.removeItem(SOURCE_KEY);
        return { source, error };
      }
    })();
  }

  return redirectResultPromise;
}
