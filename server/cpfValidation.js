import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import {
  getFirebaseAdminConfig,
  runFirestoreTransaction,
  verifyFirebaseIdToken,
} from "./firebaseAdminRest.js";
import {
  checkMemoryRateLimit,
  extractClientIp,
  formatWaitTimePt,
  hashIdentifier,
} from "./rateLimiter.js";
import { validateTurnstileToken } from "./turnstileValidation.js";

const RATE_LIMIT_COLLECTION = "_rate_limits";
const CPF_VERIFICATION_COLLECTION = "_cpf_verifications";
const CPF_TICKET_TTL_MS = 20 * 60 * 1000;

class HttpStatusError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export function normalizarCPF(valor) {
  return String(valor || "").replace(/\D/g, "");
}

export function validarCPF(valor) {
  const cpf = normalizarCPF(valor);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) {
    return false;
  }

  let soma = 0;
  for (let i = 0; i < 9; i++) soma += Number(cpf[i]) * (10 - i);
  let digito = (soma * 10) % 11;
  if (digito === 10) digito = 0;
  if (digito !== Number(cpf[9])) return false;

  soma = 0;
  for (let i = 0; i < 10; i++) soma += Number(cpf[i]) * (11 - i);
  digito = (soma * 10) % 11;
  if (digito === 10) digito = 0;
  return digito === Number(cpf[10]);
}

function mascararCPF(cpf) {
  const limpo = normalizarCPF(cpf);
  if (limpo.length !== 11) return "***.***.***-**";
  return `***.***.***-${limpo.slice(-2)}`;
}

function getTicketSecret(env = process.env) {
  return String(
    env.CPF_TICKET_SECRET ||
    process.env.CPF_TICKET_SECRET ||
    env.TURNSTILE_SECRET ||
    process.env.TURNSTILE_SECRET ||
    ""
  ).trim();
}

function createCpfVerificationTicket({ cpf, ipHash, secret }) {
  if (!secret) {
    throw new HttpStatusError(
      500,
      "server/misconfigured",
      "Configuração de segurança do servidor ausente."
    );
  }
  const nonce = randomBytes(16).toString("base64url");
  const exp = Date.now() + CPF_TICKET_TTL_MS;
  const payloadObj = {
    v: 1,
    nonce,
    cpfHash: hashIdentifier(cpf),
    ipHash,
    exp,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), "utf8").toString("base64url");
  const sigB64 = createHmac("sha256", secret).update(payloadB64).digest("base64url");
  return {
    ticket: `${payloadB64}.${sigB64}`,
    nonce,
    nonceHash: hashIdentifier(nonce),
    cpfHash: payloadObj.cpfHash,
    exp,
  };
}

function verifyCpfVerificationTicket({ ticket, cpf, secret }) {
  if (!secret) {
    throw new HttpStatusError(500, "server/misconfigured", "Configuração de segurança ausente.");
  }
  if (typeof ticket !== "string" || !ticket.includes(".")) {
    throw new HttpStatusError(
      403,
      "cpf/ticket-invalid",
      "Validação prévia de CPF ausente ou inválida. Valide seu CPF novamente."
    );
  }
  const parts = ticket.split(".");
  if (parts.length !== 2) {
    throw new HttpStatusError(403, "cpf/ticket-invalid", "Ticket de CPF inválido.");
  }
  const [payloadB64, sigB64] = parts;
  const expectedSig = createHmac("sha256", secret).update(payloadB64).digest("base64url");
  const actualBuf = Buffer.from(sigB64, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
    throw new HttpStatusError(403, "cpf/ticket-invalid", "Assinatura da validação de CPF inválida.");
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
  } catch {
    throw new HttpStatusError(403, "cpf/ticket-invalid", "Ticket de CPF corrompido.");
  }

  if (payload?.v !== 1 || typeof payload.nonce !== "string" || typeof payload.exp !== "number") {
    throw new HttpStatusError(403, "cpf/ticket-invalid", "Ticket de CPF inválido.");
  }
  if (Date.now() > payload.exp) {
    throw new HttpStatusError(
      403,
      "cpf/ticket-expired",
      "Sua validação de CPF expirou. Volte e valide seu CPF novamente."
    );
  }
  if (payload.cpfHash !== hashIdentifier(cpf)) {
    throw new HttpStatusError(
      403,
      "cpf/ticket-mismatch",
      "O CPF informado não corresponde ao CPF validado inicialmente."
    );
  }

  return {
    nonce: payload.nonce,
    nonceHash: hashIdentifier(payload.nonce),
    cpfHash: payload.cpfHash,
    exp: payload.exp,
  };
}

async function applyFirestoreRateLimit(config, { action, identifier, limit, windowMs }) {
  const docId = hashIdentifier(`${action}:${identifier}`);
  const now = Date.now();

  return runFirestoreTransaction(config, async (tx) => {
    const snap = await tx.get(RATE_LIMIT_COLLECTION, docId);
    const dados = snap.exists ? snap.data : null;
    const resetAt = Number(dados?.resetAt || 0);

    if (!dados || now >= resetAt) {
      const nextReset = now + windowMs;
      tx.set(RATE_LIMIT_COLLECTION, docId, {
        acao: action,
        count: 1,
        resetAt: nextReset,
        expiresAt: { __timestampMs: nextReset + 86400000 },
      });
      return { count: 1, resetAt: nextReset };
    }

    const currentCount = Number(dados.count || 0);
    if (currentCount >= limit) {
      const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000));
      throw new HttpStatusError(
        429,
        "rate-limit/exceeded",
        `Muitas tentativas realizadas. Aguarde ${formatWaitTimePt(retryAfterSeconds)} para tentar novamente.`,
        { retryAfterSeconds }
      );
    }

    tx.update(RATE_LIMIT_COLLECTION, docId, {
      count: currentCount + 1,
      expiresAt: { __timestampMs: resetAt + 86400000 },
    });
    return { count: currentCount + 1, resetAt };
  });
}

async function assertNotFailureLocked(config, { action, identifier, limit }) {
  const docId = hashIdentifier(`${action}:${identifier}`);
  const now = Date.now();

  await runFirestoreTransaction(config, async (tx) => {
    const snap = await tx.get(RATE_LIMIT_COLLECTION, docId);
    if (!snap.exists) return;
    const dados = snap.data;
    const resetAt = Number(dados?.resetAt || 0);
    if (now >= resetAt) return;
    if (Number(dados?.count || 0) >= limit) {
      const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000));
      throw new HttpStatusError(
        429,
        "rate-limit/exceeded",
        `Muitas tentativas sem sucesso. Aguarde ${formatWaitTimePt(retryAfterSeconds)} e tente novamente.`,
        { retryAfterSeconds }
      );
    }
  });
}

async function recordFailureLimit(config, ip) {
  await Promise.all([
    applyFirestoreRateLimit(config, {
      action: "cpf-check-fail-ip-15m",
      identifier: ip,
      limit: 5,
      windowMs: 15 * 60 * 1000,
    }).catch((err) => {
      if (err instanceof HttpStatusError && err.status === 429) throw err;
    }),
    applyFirestoreRateLimit(config, {
      action: "cpf-check-fail-ip-24h",
      identifier: ip,
      limit: 15,
      windowMs: 24 * 60 * 60 * 1000,
    }).catch((err) => {
      if (err instanceof HttpStatusError && err.status === 429) throw err;
    }),
  ]);
}

function errorResponse(error) {
  if (error instanceof HttpStatusError) {
    return {
      status: error.status,
      body: {
        success: false,
        code: error.code,
        message: error.message,
        ...error.extra,
      },
      headers: error.extra?.retryAfterSeconds
        ? { "Retry-After": String(error.extra.retryAfterSeconds) }
        : {},
    };
  }
  console.error("Erro inesperado na validação de CPF:", error?.message || error);
  return {
    status: 500,
    body: {
      success: false,
      code: "internal/error",
      message: "Não foi possível validar o CPF no momento. Tente novamente.",
    },
    headers: {},
  };
}

export async function handleVerifyCpf({ body, req, env = process.env }) {
  const clientIp = extractClientIp(req);
  const ipHash = hashIdentifier(clientIp);

  try {
    const burstMem = checkMemoryRateLimit({
      key: `cpf-verify-mem:${clientIp}`,
      limit: 10,
      windowMs: 60 * 1000,
    });
    if (!burstMem.allowed) {
      throw new HttpStatusError(
        429,
        "rate-limit/exceeded",
        `Muitas tentativas em sequência. Aguarde ${formatWaitTimePt(burstMem.retryAfterSeconds)} e tente novamente.`,
        { retryAfterSeconds: burstMem.retryAfterSeconds }
      );
    }

    const turnstileResult = await validateTurnstileToken({
      token: body?.turnstileToken,
      secret: env.TURNSTILE_SECRET || process.env.TURNSTILE_SECRET,
      allowedHostnames: env.TURNSTILE_ALLOWED_HOSTNAMES || process.env.TURNSTILE_ALLOWED_HOSTNAMES,
      remoteIp: clientIp,
    });
    if (turnstileResult.status !== 200) {
      return {
        status: turnstileResult.status,
        body: {
          success: false,
          code: "turnstile/rejected",
          message: turnstileResult.body?.message || "Verificação de segurança inválida.",
        },
        headers: {},
      };
    }

    const config = getFirebaseAdminConfig(env);
    if (!config) {
      return {
        status: 503,
        body: {
          success: false,
          code: "server/firebase-admin-unconfigured",
          message: "Serviço de validação de CPF não configurado no servidor.",
        },
        headers: {},
      };
    }

    await Promise.all([
      assertNotFailureLocked(config, {
        action: "cpf-check-fail-ip-15m",
        identifier: clientIp,
        limit: 5,
      }),
      assertNotFailureLocked(config, {
        action: "cpf-check-fail-ip-24h",
        identifier: clientIp,
        limit: 15,
      }),
      applyFirestoreRateLimit(config, {
        action: "cpf-check-ip-burst",
        identifier: clientIp,
        limit: 5,
        windowMs: 60 * 1000,
      }),
      applyFirestoreRateLimit(config, {
        action: "cpf-check-ip-window",
        identifier: clientIp,
        limit: 15,
        windowMs: 15 * 60 * 1000,
      }),
    ]);

    const cpf = normalizarCPF(body?.cpf);
    if (!validarCPF(cpf)) {
      await recordFailureLimit(config, clientIp);
      throw new HttpStatusError(400, "cpf/invalido", "O CPF informado é inválido.");
    }

    const cpfHash = hashIdentifier(cpf);
    await Promise.all([
      applyFirestoreRateLimit(config, {
        action: "cpf-check-cpf-15m",
        identifier: cpfHash,
        limit: 5,
        windowMs: 15 * 60 * 1000,
      }),
      applyFirestoreRateLimit(config, {
        action: "cpf-check-cpf-24h",
        identifier: cpfHash,
        limit: 10,
        windowMs: 24 * 60 * 60 * 1000,
      }),
    ]);

    const ticket = createCpfVerificationTicket({
      cpf,
      ipHash,
      secret: getTicketSecret(env),
    });

    const checkResult = await runFirestoreTransaction(config, async (tx) => {
      const snap = await tx.get("cpfs", cpf);
      if (!snap.exists) {
        return { ok: false, reason: "not-found" };
      }
      const dados = snap.data || {};
      if (dados.origem !== "cadastro-cpf") {
        return { ok: false, reason: "invalid-origin" };
      }
      if (dados.uid) {
        return { ok: false, reason: "already-linked" };
      }

      tx.set(
        CPF_VERIFICATION_COLLECTION,
        ticket.nonceHash,
        {
          cpfHash: ticket.cpfHash,
          ipHash,
          createdAt: { __timestampMs: Date.now() },
          expiresAt: { __timestampMs: ticket.exp },
          used: false,
        },
        { exists: false }
      );
      return { ok: true };
    });

    if (!checkResult.ok) {
      console.warn(
        `[CPF-CHECK-DENIED] ipHash=${ipHash.slice(0, 12)} cpf=${mascararCPF(cpf)} reason=${checkResult.reason}`
      );
      await recordFailureLimit(config, clientIp);
      throw new HttpStatusError(
        403,
        "cpf/nao-autorizado",
        "CPF não autorizado ou já vinculado a uma conta. Confira os dígitos ou procure a administração."
      );
    }

    return {
      status: 200,
      body: {
        success: true,
        verificationTicket: ticket.ticket,
        expiresAt: ticket.exp,
      },
      headers: {},
    };
  } catch (error) {
    return errorResponse(error);
  }
}

export async function handleLinkCpf({ body, req, env = process.env }) {
  const clientIp = extractClientIp(req);

  try {
    const burstMem = checkMemoryRateLimit({
      key: `cpf-link-mem:${clientIp}`,
      limit: 10,
      windowMs: 60 * 1000,
    });
    if (!burstMem.allowed) {
      throw new HttpStatusError(
        429,
        "rate-limit/exceeded",
        `Muitas tentativas em sequência. Aguarde ${formatWaitTimePt(burstMem.retryAfterSeconds)} e tente novamente.`,
        { retryAfterSeconds: burstMem.retryAfterSeconds }
      );
    }

    const config = getFirebaseAdminConfig(env);
    if (!config) {
      return {
        status: 503,
        body: {
          success: false,
          code: "server/firebase-admin-unconfigured",
          message: "Serviço de vinculação de CPF não configurado no servidor.",
        },
        headers: {},
      };
    }

    const authHeader = String(req?.headers?.authorization || "");
    const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : "";
    const idToken = bearerToken || String(body?.idToken || "").trim();

    let authUser;
    try {
      authUser = await verifyFirebaseIdToken(idToken, config.projectId);
    } catch (authError) {
      throw new HttpStatusError(
        401,
        "auth/unauthorized",
        authError?.message || "Autenticação inválida ou expirada."
      );
    }

    await applyFirestoreRateLimit(config, {
      action: "cpf-link-uid",
      identifier: authUser.uid,
      limit: 5,
      windowMs: 10 * 60 * 1000,
    });
    await applyFirestoreRateLimit(config, {
      action: "cpf-link-ip",
      identifier: clientIp,
      limit: 15,
      windowMs: 10 * 60 * 1000,
    });

    const cpf = normalizarCPF(body?.cpf);
    if (!validarCPF(cpf)) {
      throw new HttpStatusError(400, "cpf/invalido", "O CPF informado é inválido.");
    }

    let verifiedTicket = null;
    if (body?.verificationTicket) {
      verifiedTicket = verifyCpfVerificationTicket({
        ticket: body.verificationTicket,
        cpf,
        secret: getTicketSecret(env),
      });
    } else if (body?.turnstileToken) {
      const turnstileResult = await validateTurnstileToken({
        token: body.turnstileToken,
        secret: env.TURNSTILE_SECRET || process.env.TURNSTILE_SECRET,
        allowedHostnames: env.TURNSTILE_ALLOWED_HOSTNAMES || process.env.TURNSTILE_ALLOWED_HOSTNAMES,
        remoteIp: clientIp,
      });
      if (turnstileResult.status !== 200) {
        return {
          status: turnstileResult.status,
          body: {
            success: false,
            code: "turnstile/rejected",
            message: turnstileResult.body?.message || "Verificação de segurança inválida.",
          },
          headers: {},
        };
      }
    } else {
      throw new HttpStatusError(
        400,
        "cpf/validation-required",
        "Validação de segurança ausente. Confirme seu CPF novamente."
      );
    }

    const now = Date.now();
    await runFirestoreTransaction(config, async (tx) => {
      const [cpfSnap, userSnap, ticketSnap] = await Promise.all([
        tx.get("cpfs", cpf),
        tx.get("users", authUser.uid),
        verifiedTicket ? tx.get(CPF_VERIFICATION_COLLECTION, verifiedTicket.nonceHash) : Promise.resolve(null),
      ]);

      if (verifiedTicket) {
        if (!ticketSnap?.exists) {
          throw new HttpStatusError(403, "cpf/ticket-invalid", "Validação de CPF não encontrada. Valide novamente.");
        }
        const tData = ticketSnap.data || {};
        if (tData.used === true) {
          throw new HttpStatusError(403, "cpf/ticket-used", "Esta validação de CPF já foi utilizada.");
        }
        if (Number(tData.expiresAt || 0) < now) {
          throw new HttpStatusError(403, "cpf/ticket-expired", "Sua validação de CPF expirou. Valide novamente.");
        }
        if (tData.cpfHash !== verifiedTicket.cpfHash) {
          throw new HttpStatusError(403, "cpf/ticket-mismatch", "O CPF não confere com a validação inicial.");
        }
      }

      if (!userSnap.exists) {
        throw new HttpStatusError(
          400,
          "user/profile-not-found",
          "Perfil do usuário não encontrado. Complete os dados antes de vincular o CPF."
        );
      }

      const userData = userSnap.data || {};
      if (userData.cpfVinculado === true && userData.cpf && userData.cpf !== cpf) {
        throw new HttpStatusError(
          409,
          "user/cpf-already-bound",
          "Esta conta já possui outro CPF vinculado."
        );
      }

      if (!cpfSnap.exists) {
        throw new HttpStatusError(
          403,
          "cpf/nao-autorizado",
          "CPF não autorizado ou já vinculado a uma conta."
        );
      }

      const cpfData = cpfSnap.data || {};
      if (cpfData.origem !== "cadastro-cpf") {
        throw new HttpStatusError(
          403,
          "cpf/origem-invalida",
          "CPF não autorizado ou já vinculado a uma conta."
        );
      }

      if (cpfData.uid && cpfData.uid !== authUser.uid) {
        throw new HttpStatusError(
          409,
          "cpf/ja-vinculado",
          "Este CPF já está vinculado a outra conta."
        );
      }

      tx.update("users", authUser.uid, {
        cpf,
        cpfVinculado: true,
        atualizadoEm: { __timestampMs: now },
      });

      tx.update("cpfs", cpf, {
        uid: authUser.uid,
        origem: "pre-cadastro-vinculado",
        atualizadoEm: { __timestampMs: now },
      });

      if (verifiedTicket) {
        tx.update(CPF_VERIFICATION_COLLECTION, verifiedTicket.nonceHash, {
          used: true,
          usedByUid: authUser.uid,
          usedAt: { __timestampMs: now },
        });
      }
    });

    return {
      status: 200,
      body: {
        success: true,
        cpf,
        uid: authUser.uid,
      },
      headers: {},
    };
  } catch (error) {
    return errorResponse(error);
  }
}
