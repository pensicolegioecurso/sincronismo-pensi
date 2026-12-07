import { enforceTurnstileRateLimit, validateTurnstileToken } from "../server/turnstileValidation.js";

function enviar(res, status, body) {
  return res.status(status).json(body);
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return enviar(res, 405, { success: false, message: "Método não permitido." });
  }

  const rate = enforceTurnstileRateLimit(req);
  if (!rate.allowed) {
    res.setHeader("Retry-After", String(rate.retryAfterSeconds));
    return enviar(res, rate.status, rate.body);
  }

  const result = await validateTurnstileToken({
    token: req.body?.token,
    secret: process.env.TURNSTILE_SECRET,
    allowedHostnames: process.env.TURNSTILE_ALLOWED_HOSTNAMES,
    remoteIp: rate.ip,
  });
  return enviar(res, result.status, result.body);
}
