import {
  firebaseSetAuthDisabled,
  firestoreFindUserByEmail,
  firestoreGetDocument,
  getFirebaseAdminConfig,
  runFirestoreTransaction,
  verifyFirebaseIdToken,
} from "./firebaseAdminRest.js";
import { checkMemoryRateLimit, extractClientIp } from "./rateLimiter.js";

const EMAIL_INSTITUCIONAL = /^[^\s@]+@pensi\.com\.br$/i;
const MAX_TENTATIVAS = 3;

const normalizar = (valor) =>
  String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

const cargosDoPerfil = (perfil) => [
  ...new Set(
    [...(Array.isArray(perfil?.cargos) ? perfil.cargos : []), perfil?.cargo]
      .filter(Boolean)
      .map(normalizar)
  ),
];

function extrairBearerToken(req) {
  const authHeader = req?.headers?.authorization || req?.headers?.Authorization;
  if (typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) return "";
  return authHeader.slice(7).trim();
}

function jsonResp(status, body, headers = {}) {
  return { status, body, headers };
}

export async function handleLoginAttempt({ body, req, env = process.env }) {
  const config = getFirebaseAdminConfig(env);
  if (!config) {
    return jsonResp(500, {
      success: false,
      code: "server/misconfigured",
      message: "Configuração do servidor Firebase ausente.",
    });
  }

  const action = String(body?.action || "").trim().toLowerCase();
  const ip = extractClientIp(req);

  try {
    if (action === "status") {
      const rate = checkMemoryRateLimit({ key: `login-status:${ip}`, limit: 60, windowMs: 60 * 1000 });
      if (!rate.allowed) {
        return jsonResp(429, { success: false, message: "Muitas consultas. Tente novamente em instantes." }, { "Retry-After": String(rate.retryAfterSeconds) });
      }
      const email = String(body?.email || "").trim().toLowerCase();
      if (!EMAIL_INSTITUCIONAL.test(email)) {
        return jsonResp(200, { success: true, tentativas: 0, bloqueado: false });
      }
      const encontrado = await firestoreFindUserByEmail(config, email);
      if (!encontrado.exists) {
        return jsonResp(200, { success: true, tentativas: 0, bloqueado: false });
      }
      const dados = encontrado.data || {};
      const tentativas = Number(dados.tentativasSenha || 0);
      const bloqueado = dados.loginBloqueado === true || dados.acessoBloqueado === true || tentativas >= MAX_TENTATIVAS;
      if (tentativas >= MAX_TENTATIVAS && (dados.loginBloqueado !== true || dados.acessoBloqueado !== true)) {
        await runFirestoreTransaction(config, async (tx) => {
          const atual = await tx.get("users", encontrado.id);
          if (!atual.exists) return;
          const perfil = atual.data || {};
          if (Number(perfil.tentativasSenha || 0) >= MAX_TENTATIVAS) {
            tx.update("users", encontrado.id, {
              tentativasSenha: MAX_TENTATIVAS,
              loginBloqueado: true,
              acessoBloqueado: true,
            });
          }
        });
      }
      return jsonResp(200, {
        success: true,
        tentativas: bloqueado ? MAX_TENTATIVAS : tentativas,
        bloqueado,
        limiteTentativas: MAX_TENTATIVAS,
      });
    }

    if (action === "fail") {
      const rate = checkMemoryRateLimit({ key: `login-fail:${ip}`, limit: 60, windowMs: 10 * 60 * 1000 });
      if (!rate.allowed) {
        return jsonResp(429, { success: false, message: "Muitas tentativas. Aguarde um instante." }, { "Retry-After": String(rate.retryAfterSeconds) });
      }
      const email = String(body?.email || "").trim().toLowerCase();
      if (!EMAIL_INSTITUCIONAL.test(email)) {
        return jsonResp(200, { success: true, tentativas: 0, bloqueado: false });
      }
      const encontrado = await firestoreFindUserByEmail(config, email);
      if (!encontrado.exists || !encontrado.id) {
        return jsonResp(200, { success: true, tentativas: 0, bloqueado: false });
      }
      const resultado = await runFirestoreTransaction(config, async (tx) => {
        const atual = await tx.get("users", encontrado.id);
        if (!atual.exists) return { tentativas: 0, bloqueado: false };
        const dados = atual.data || {};
        if (dados.loginBloqueado === true || dados.acessoBloqueado === true) {
          return { tentativas: MAX_TENTATIVAS, bloqueado: true };
        }
        const total = Math.min(MAX_TENTATIVAS, Number(dados.tentativasSenha || 0) + 1);
        const bloqueado = total >= MAX_TENTATIVAS;
        tx.update("users", encontrado.id, {
          tentativasSenha: total,
          loginBloqueado: bloqueado,
          ...(bloqueado ? { acessoBloqueado: true } : {}),
        });
        return { tentativas: total, bloqueado };
      });
      return jsonResp(200, { success: true, limiteTentativas: MAX_TENTATIVAS, ...resultado });
    }

    if (action === "reset") {
      const idToken = extrairBearerToken(req);
      const tokenInfo = await verifyFirebaseIdToken(idToken, config.projectId);
      await runFirestoreTransaction(config, async (tx) => {
        const atual = await tx.get("users", tokenInfo.uid);
        if (!atual.exists) return;
        const dados = atual.data || {};
        if (dados.loginBloqueado !== true && dados.acessoBloqueado !== true && Number(dados.tentativasSenha || 0) > 0) {
          tx.update("users", tokenInfo.uid, { tentativasSenha: 0 });
        }
      });
      return jsonResp(200, { success: true });
    }

    if (action === "unlock") {
      const idToken = extrairBearerToken(req);
      const tokenInfo = await verifyFirebaseIdToken(idToken, config.projectId);
      const targetUid = String(body?.uid || "").trim();
      if (!targetUid) {
        return jsonResp(400, { success: false, message: "Usuário alvo não informado." });
      }
      const [gestorSnap, alvoSnap] = await Promise.all([
        firestoreGetDocument(config, "users", tokenInfo.uid),
        firestoreGetDocument(config, "users", targetUid),
      ]);
      if (!gestorSnap.exists || !alvoSnap.exists) {
        return jsonResp(404, { success: false, message: "Usuário não encontrado." });
      }
      const gestor = gestorSnap.data || {};
      const cargosGestor = cargosDoPerfil(gestor);
      const ehGestorGeral = cargosGestor.some((c) => ["admin", "administrador", "nucleo"].includes(c));

      if (!ehGestorGeral) {
        return jsonResp(403, { success: false, message: "Sem permissão para desbloquear este usuário." });
      }

      await firebaseSetAuthDisabled(config, targetUid, false);
      await runFirestoreTransaction(config, async (tx) => {
        const atual = await tx.get("users", targetUid);
        if (!atual.exists) return;
        tx.update("users", targetUid, {
          tentativasSenha: 0,
          loginBloqueado: false,
          acessoBloqueado: false,
        });
      });
      return jsonResp(200, { success: true });
    }

    return jsonResp(400, { success: false, message: "Ação inválida." });
  } catch (error) {
    console.error("Erro em /api/login-attempt:", error?.message || error);
    return jsonResp(500, {
      success: false,
      message: "Não foi possível processar a solicitação de login.",
    });
  }
}
