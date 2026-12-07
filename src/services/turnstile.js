export async function validarTurnstile(token) {
  if (!token) {
    const error = new Error("Resolva a verificação de segurança antes de continuar.");
    error.code = "turnstile/missing-token";
    throw error;
  }

  let response;
  try {
    response = await fetch("/api/verify-turnstile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
  } catch {
    const error = new Error("Não foi possível validar a verificação. Confira sua conexão e tente novamente.");
    error.code = "turnstile/network-error";
    throw error;
  }

  let result;
  try { result = await response.json(); } catch { result = null; }
  if (!response.ok || result?.success !== true) {
    const error = new Error(result?.message || "A verificação expirou ou não foi aprovada. Resolva um novo desafio.");
    error.code = "turnstile/rejected";
    throw error;
  }
  return true;
}
