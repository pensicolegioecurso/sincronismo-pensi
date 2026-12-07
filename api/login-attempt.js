import { handleLoginAttempt } from "../server/loginAttempt.js";

function enviar(res, status, body, headers = {}) {
  for (const [k, v] of Object.entries(headers)) {
    res.setHeader(k, v);
  }
  return res.status(status).json(body);
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return enviar(res, 405, { success: false, message: "Método não permitido." });
  }

  const result = await handleLoginAttempt({
    body: req.body,
    req,
    env: process.env,
  });
  return enviar(res, result.status, result.body, result.headers);
}
