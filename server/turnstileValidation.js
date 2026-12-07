import { randomUUID } from "node:crypto";
import { checkMemoryRateLimit, extractClientIp, formatWaitTimePt } from "./rateLimiter.js";

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

function parseAllowedHostnames(value) {
  return String(value || "")
    .split(",")
    .map((hostname) => hostname.trim().toLowerCase().replace(/\.$/, ""))
    .filter(Boolean);
}

export function enforceTurnstileRateLimit(req) {
  const ip = extractClientIp(req);
  const check = checkMemoryRateLimit({
    key: `turnstile-ip:${ip}`,
    limit: 25,
    windowMs: 60 * 1000,
  });

  if (!check.allowed) {
    return {
      allowed: false,
      retryAfterSeconds: check.retryAfterSeconds,
      status: 429,
      body: {
        success: false,
        code: "rate-limit/exceeded",
        retryAfterSeconds: check.retryAfterSeconds,
        message: `Muitas verificações em sequência. Aguarde ${formatWaitTimePt(check.retryAfterSeconds)} e tente novamente.`,
      },
    };
  }

  return { allowed: true, ip };
}

export async function validateTurnstileToken({ token, secret, allowedHostnames, remoteIp }) {
  const hostnames = parseAllowedHostnames(allowedHostnames);
  if (!secret || hostnames.length === 0) {
    console.error("TURNSTILE_SECRET/TURNSTILE_ALLOWED_HOSTNAMES ausente.");
    return { status: 500, body: { success: false, message: "Verificação indisponível. Confira a configuração do servidor." } };
  }

  const normalizedToken = typeof token === "string" ? token.trim() : "";
  if (!normalizedToken || normalizedToken.length > 2048) {
    return { status: 400, body: { success: false, message: "Desafio ausente ou inválido. Resolva a verificação novamente." } };
  }

  try {
    const payload = { secret, response: normalizedToken, idempotency_key: randomUUID() };
    if (remoteIp && remoteIp !== "unknown" && !remoteIp.startsWith("127.") && remoteIp !== "::1") {
      payload.remoteip = remoteIp;
    }

    const response = await fetch(SITEVERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      console.error("Falha HTTP na validação Turnstile:", response.status);
      return { status: 502, body: { success: false, message: "Não foi possível validar o desafio. Tente novamente." } };
    }

    const result = await response.json();
    const hostname = String(result.hostname || "").toLowerCase().replace(/\.$/, "");
    const valid = result.success === true
      && result.action === "auth"
      && hostnames.includes(hostname);

    if (!valid) {
      return { status: 400, body: { success: false, message: "Verificação inválida ou expirada. Resolva um novo desafio." } };
    }

    return { status: 200, body: { success: true } };
  } catch (error) {
    console.error("Erro ao consultar Cloudflare Turnstile:", error);
    return { status: 502, body: { success: false, message: "Não foi possível validar o desafio. Tente novamente." } };
  }
}
