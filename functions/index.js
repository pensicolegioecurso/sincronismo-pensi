import { createHash, randomBytes } from "node:crypto";
import { initializeApp } from "firebase-admin/app";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import { FieldValue, Timestamp, getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { SecretManagerServiceClient } from "@google-cloud/secret-manager";
import { defineSecret, defineString } from "firebase-functions/params";
import { HttpsError, onCall, onRequest } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { onDocumentCreated, onDocumentWritten } from "firebase-functions/v2/firestore";
import { google } from "googleapis";

initializeApp();

const db = getFirestore();
const adminAuth = getAdminAuth();
const secrets = new SecretManagerServiceClient();
const googleClientId = defineString("GOOGLE_CLIENT_ID");
const googleClientSecret = defineSecret("GOOGLE_CLIENT_SECRET");
const GOOGLE_REFRESH_TOKEN_SECRET = "GOOGLE_REFRESH_TOKEN";
const GOOGLE_SCOPE = "https://www.googleapis.com/auth/gmail.send";
const GOOGLE_REDIRECT_URI = "https://us-central1-sincronismo-digital-pensi.cloudfunctions.net/gmailOAuthCallback";
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const DELIVERY_LOCK_TTL_MS = 10 * 60 * 1000;
const RATE_LIMIT_COLLECTION = "_rate_limits";
const CPF_VERIFICATION_COLLECTION = "_cpf_verifications";
const CPF_TICKET_TTL_MS = 20 * 60 * 1000;

async function registrarAlteracaoIndexada(tipo, id, eventId, deleted) {
  const indexRef = db.collection("_sync_indexes").doc(tipo);
  const changeRef = db.collection("_sync_changes").doc(tipo).collection("items").doc(id);
  await db.runTransaction(async (transaction) => {
    const [indexSnap, changeSnap] = await Promise.all([
      transaction.get(indexRef),
      transaction.get(changeRef),
    ]);
    if (changeSnap.exists && changeSnap.data().eventId === eventId) return;

    const index = indexSnap.exists ? indexSnap.data() : {};
    const revision = Number(index.revision || 0) + 1;
    transaction.set(indexRef, { revision, updatedAt: Timestamp.now() });
    transaction.set(changeRef, {
      entityId: id,
      revision,
      updatedAt: Timestamp.now(),
      deleted,
      eventId,
    });
  });
}

export const indexarAlteracoesUsuarios = onDocumentWritten("users/{userId}", async (event) => {
  await registrarAlteracaoIndexada(
    "users",
    event.params.userId,
    event.id,
    !event.data?.after.exists
  );
});

export const sincronizarDiretorioDirect = onDocumentWritten("users/{userId}", async (event) => {
  const contatoRef = db.collection("direct_contacts").doc(event.params.userId);
  if (!event.data?.after.exists) {
    await contatoRef.delete();
    return;
  }
  const perfil = event.data.after.data();
  if (event.data.before.exists) {
    const anterior = event.data.before.data();
    const camposContato = ["nome", "email", "cargo", "cargos", "unidade", "unidadesComando"];
    if (camposContato.every((campo) => JSON.stringify(anterior[campo] ?? null) === JSON.stringify(perfil[campo] ?? null))) return;
  }
  const cargos = Array.isArray(perfil.cargos) ? perfil.cargos : [];
  const cargo = perfil.cargo || "";
  const ehRegional = cargos.includes("regional") || cargo === "regional";
  const unidade = perfil.unidade === undefined ? "" : perfil.unidade;
  const unidadesComando = perfil.unidadesComando;
  const unidades = ehRegional
    ? Array.isArray(unidadesComando)
      ? unidadesComando
      : typeof unidadesComando === "string" ? unidadesComando.split(",") : []
    : Array.isArray(unidade)
      ? unidade
      : typeof unidade === "string" ? unidade.split(",") : [];

  await contatoRef.set({
    uid: event.params.userId,
    nome: perfil.nome || "",
    email: perfil.email || "",
    cargo,
    cargos,
    unidade,
    unidades,
    updatedAt: Timestamp.now(),
  });
});

export const indexarAlteracoesContatosDirect = onDocumentWritten("direct_contacts/{contactUid}", async (event) => {
  await registrarAlteracaoIndexada(
    "contacts",
    event.params.contactUid,
    event.id,
    !event.data?.after.exists
  );
});

export const indexarAlteracoesSolicitacoes = onDocumentWritten(
  "solicitacoes_vinculo_professor/{requestId}",
  async (event) => {
    await registrarAlteracaoIndexada(
      "requests",
      event.params.requestId,
      event.id,
      !event.data?.after.exists
    );
  }
);

export const enviarNotificacaoPush = onDocumentCreated(
  "users/{userId}/notifications/{notificationId}",
  async (event) => {
    const notification = event.data?.data();
    if (!notification) return;

    const devices = await db
      .collection("users")
      .doc(event.params.userId)
      .collection("notificationDevices")
      .get();
    const validDevices = devices.docs.filter((device) => typeof device.data().token === "string" && device.data().token);
    if (!validDevices.length) return;

    const title = String(notification.title || "Nova atividade").slice(0, 120);
    const body = String(notification.message || notification.actorName || "Você recebeu uma nova notificação.").slice(0, 500);
    const messaging = getMessaging();

    for (let offset = 0; offset < validDevices.length; offset += 500) {
      const batch = validDevices.slice(offset, offset + 500);
      const response = await messaging.sendEachForMulticast({
        tokens: batch.map((device) => device.data().token),
        data: { title, body, url: "/login" },
        webpush: { headers: { Urgency: "high" } },
      });

      const staleTokens = batch.filter((_, index) => {
        const code = response.responses[index]?.error?.code;
        return code === "messaging/invalid-registration-token"
          || code === "messaging/registration-token-not-registered";
      });
      await Promise.all(staleTokens.map((device) => device.ref.delete()));
    }
  }
);

export const notificarMensagemDireta = onDocumentCreated(
  "direct_chats/{chatId}/messages/{messageId}",
  async (event) => {
    const message = event.data?.data();
    const senderUid = String(message?.senderUid || "");
    const text = String(message?.text || "").trim();
    if (!senderUid || !text) return;

    const chatRef = db.collection("direct_chats").doc(event.params.chatId);
    const chatSnapshot = await chatRef.get();
    if (!chatSnapshot.exists) return;

    const chat = chatSnapshot.data();
    const participants = Array.isArray(chat.participants) ? chat.participants : [];
    if (chat.isReminderGroup || participants.length !== 2 || !participants.includes(senderUid)) return;

    const recipientUid = participants.find((uid) => uid !== senderUid);
    if (!recipientUid) return;

    const senderName = String(message.senderName || chat.names?.[senderUid] || "Alguém").slice(0, 100);
    const notificationRef = db
      .collection("users")
      .doc(recipientUid)
      .collection("notifications")
      .doc(`direct_${event.params.chatId}_${event.params.messageId}`);

    await db.runTransaction(async (transaction) => {
      const [currentChat, existingNotification] = await Promise.all([
        transaction.get(chatRef),
        transaction.get(notificationRef),
      ]);
      if (!currentChat.exists || existingNotification.exists) return;

      const currentParticipants = currentChat.data().participants;
      if (
        !Array.isArray(currentParticipants)
        || currentParticipants.length !== 2
        || !currentParticipants.includes(senderUid)
        || !currentParticipants.includes(recipientUid)
      ) {
        return;
      }

      transaction.update(chatRef, {
        [`unreadCounts.${recipientUid}`]: FieldValue.increment(1),
      });
      transaction.create(notificationRef, {
        type: "direct_message",
        title: "Nova mensagem",
        message: `Você tem uma nova mensagem de ${senderName}.`,
        actorUid: senderUid,
        actorName: senderName,
        checkId: null,
        sourceId: event.params.chatId,
        sourceItemId: event.params.messageId,
        createdAt: FieldValue.serverTimestamp(),
        readAt: null,
      });
    });
  }
);

function sha256(valor) {
  return createHash("sha256").update(String(valor || "")).digest("hex");
}

function normalizarCPF(valor) {
  return String(valor || "").replace(/\D/g, "");
}

function validarCPF(valor) {
  const cpf = normalizarCPF(valor);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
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

async function verificarSemBloqueioFalha(acao, identificador, limite) {
  const chave = sha256(`${acao}:${identificador}`);
  const snap = await db.collection(RATE_LIMIT_COLLECTION).doc(chave).get();
  if (!snap.exists) return;
  const dados = snap.data();
  if (Date.now() < Number(dados.resetAt || 0) && Number(dados.count || 0) >= limite) {
    throw new HttpsError("resource-exhausted", "Muitas tentativas sem sucesso. Aguarde um pouco e tente novamente.");
  }
}

async function aplicarRateLimit(acao, identificador, limite, janelaMs) {
  const chave = createHash("sha256").update(`${acao}:${identificador}`).digest("hex");
  const ref = db.collection(RATE_LIMIT_COLLECTION).doc(chave);
  const agora = Date.now();
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const dados = snap.exists ? snap.data() : null;
    if (!dados || agora >= Number(dados.resetAt || 0)) {
      tx.set(ref, { acao, count: 1, resetAt: agora + janelaMs, expiresAt: Timestamp.fromMillis(agora + janelaMs + 86400000) });
      return;
    }
    if (Number(dados.count || 0) >= limite) throw new HttpsError("resource-exhausted", "Muitas tentativas. Aguarde um pouco e tente novamente.");
    tx.update(ref, { count: FieldValue.increment(1), expiresAt: Timestamp.fromMillis(Number(dados.resetAt) + 86400000) });
  });
}

const normalizar = (valor) => String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
const cargosDoUsuario = (usuario) => [...(Array.isArray(usuario?.cargos) ? usuario.cargos : []), usuario?.cargo].filter(Boolean).map(normalizar);
const podeAdministrar = (usuario) => cargosDoUsuario(usuario).some((cargo) => ["admin", "administrador", "nucleo"].includes(cargo));
const ehProfessor = (usuario) => cargosDoUsuario(usuario).includes("professor");

function exigirAdminOuNucleo(request) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Entre na sua conta para continuar.");
  if (!String(request.auth.token.email || "").toLowerCase().endsWith("@pensi.com.br")) {
    throw new HttpsError("permission-denied", "Ãƒâ€° necessÃƒÂ¡ria uma conta institucional.");
  }
  return request.auth.uid;
}

async function obterPerfilGestor(uid) {
  const snapshot = await db.collection("users").doc(uid).get();
  if (!snapshot.exists || !podeAdministrar(snapshot.data())) {
    throw new HttpsError("permission-denied", "Somente Admin ou NÃƒÂºcleo pode realizar esta aÃƒÂ§ÃƒÂ£o.");
  }
  return snapshot.data();
}

function unidadesDoPerfil(perfil) {
  const unidade = Array.isArray(perfil?.unidade) ? perfil.unidade : String(perfil?.unidade || "").split(",");
  const unidadesTurmas = perfil?.turmas && typeof perfil.turmas === "object" && !Array.isArray(perfil.turmas)
    ? Object.keys(perfil.turmas)
    : String(perfil?.turmas || "").split(/[|\n]+/).map((bloco) => {
      const separador = bloco.indexOf(":");
      return separador > 0 ? bloco.slice(0, separador) : "";
    }).filter(Boolean);
  return [...new Set([...unidade, ...unidadesTurmas].map((item) => normalizar(item)).filter(Boolean))];
}

function cargosDoPerfil(perfil) {
  return [...new Set([...(Array.isArray(perfil?.cargos) ? perfil.cargos : []), perfil?.cargo].filter(Boolean).map(normalizar))];
}

function unidadesComandadas(perfil) {
  const unidades = Array.isArray(perfil?.unidadesComando) ? perfil.unidadesComando : String(perfil?.unidadesComando || "").split(",");
  return [...new Set(unidades.map(normalizar).filter(Boolean))];
}

const EMAIL_INSTITUCIONAL = /^[^\s@]+@pensi\.com\.br$/i;
const MAX_TENTATIVAS_LOGIN = 3;

export const consultarEstadoLogin = onCall({ region: "us-central1", cors: true }, async (request) => {
  const email = String(request.data?.email || "").trim().toLowerCase();
  const ip = String(request.rawRequest?.ip || "desconhecido");
  await aplicarRateLimit("login-ip", ip, 60, 60 * 1000);
  if (email) await aplicarRateLimit("login-email", email, 40, 10 * 60 * 1000);
  if (!EMAIL_INSTITUCIONAL.test(email)) return { tentativas: 0, bloqueado: false };
  try {
    const conta = await adminAuth.getUserByEmail(email);
    const perfilSnap = await db.collection("users").doc(conta.uid).get();
    if (!perfilSnap.exists) return { tentativas: 0, bloqueado: conta.disabled === true };
    const perfil = perfilSnap.data();
    const tentativas = Number(perfil.tentativasSenha || 0);
    return {
      tentativas,
      bloqueado: perfil.loginBloqueado === true || perfil.acessoBloqueado === true || tentativas >= MAX_TENTATIVAS_LOGIN || conta.disabled === true,
    };
  } catch (error) {
    if (error?.code === "auth/user-not-found") return { tentativas: 0, bloqueado: false };
    throw new HttpsError("internal", "Não foi possível consultar o acesso.");
  }
});

export const registrarFalhaLogin = onCall({ region: "us-central1", cors: true }, async (request) => {
  const email = String(request.data?.email || "").trim().toLowerCase();
  await aplicarRateLimit("login-failure-ip", String(request.rawRequest?.ip || "desconhecido"), 60, 10 * 60 * 1000);
  if (email) await aplicarRateLimit("login-failure-email", email, 20, 10 * 60 * 1000);
  if (!EMAIL_INSTITUCIONAL.test(email)) return { tentativas: 0, bloqueado: false };
  try {
    const conta = await adminAuth.getUserByEmail(email);
    const userRef = db.collection("users").doc(conta.uid);
    const perfilSnap = await userRef.get();
    if (!perfilSnap.exists) return { tentativas: 0, bloqueado: false };
    const perfilAtual = perfilSnap.data();
    if (perfilAtual.loginBloqueado === true || perfilAtual.acessoBloqueado === true || conta.disabled) {
      return { tentativas: MAX_TENTATIVAS_LOGIN, bloqueado: true };
    }
    const tentativas = await db.runTransaction(async (tx) => {
      const atual = await tx.get(userRef);
      if (!atual.exists) return 0;
      const dados = atual.data();
      if (dados.loginBloqueado === true || dados.acessoBloqueado === true) return MAX_TENTATIVAS_LOGIN;
      const total = Math.min(MAX_TENTATIVAS_LOGIN, Number(dados.tentativasSenha || 0) + 1);
      const bloqueado = total >= MAX_TENTATIVAS_LOGIN;
      tx.update(userRef, {
        tentativasSenha: total,
        loginBloqueado: bloqueado,
        ...(bloqueado ? { acessoBloqueado: true } : {}),
      });
      return total;
    });
    const bloqueado = tentativas >= MAX_TENTATIVAS_LOGIN;
    if (bloqueado) await adminAuth.updateUser(conta.uid, { disabled: true });
    return { tentativas, bloqueado };
  } catch (error) {
    if (error?.code === "auth/user-not-found") return { tentativas: 0, bloqueado: false };
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Não foi possível registrar a tentativa.");
  }
});

export const limparTentativasLogin = onCall({ region: "us-central1", cors: true }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Entre novamente para continuar.");
  await aplicarRateLimit("login-reset", request.auth.uid, 20, 60 * 60 * 1000);
  const userRef = db.collection("users").doc(request.auth.uid);
  const perfilSnap = await userRef.get();
  if (perfilSnap.exists) {
    const perfil = perfilSnap.data();
    if (perfil.loginBloqueado !== true && perfil.acessoBloqueado !== true) {
      await userRef.update({ tentativasSenha: 0 });
    }
  }
  return { ok: true };
});

export const desbloquearLoginProfessor = onCall({ region: "us-central1", cors: true }, async (request) => {
  if (!request.auth || !String(request.auth.token.email || "").toLowerCase().endsWith("@pensi.com.br")) {
    throw new HttpsError("unauthenticated", "Entre na sua conta institucional para continuar.");
  }
  await aplicarRateLimit("login-unlock", request.auth.uid, 40, 60 * 60 * 1000);
  const gestorSnap = await db.collection("users").doc(request.auth.uid).get();
  const alvoRef = db.collection("users").doc(String(request.data?.uid || ""));
  const alvoSnap = await alvoRef.get();
  if (!gestorSnap.exists || !alvoSnap.exists) throw new HttpsError("not-found", "Usuário não encontrado.");
  const gestor = gestorSnap.data();
  const cargosGestor = cargosDoPerfil(gestor);
  const ehGestorGeral = cargosGestor.some((cargo) => ["admin", "administrador", "nucleo"].includes(cargo));
  if (!ehGestorGeral) throw new HttpsError("permission-denied", "Apenas Admin ou Núcleo pode desbloquear este usuário.");
  await adminAuth.updateUser(alvoSnap.id, { disabled: false });
  await alvoRef.update({ tentativasSenha: 0, loginBloqueado: false, acessoBloqueado: false });
  const emailAlvo = String(alvo.email || "").trim().toLowerCase();
  if (emailAlvo) {
    await Promise.all([
      db.collection(RATE_LIMIT_COLLECTION).doc(sha256(`login-email:${emailAlvo}`)).delete().catch(() => {}),
      db.collection(RATE_LIMIT_COLLECTION).doc(sha256(`login-failure-email:${emailAlvo}`)).delete().catch(() => {}),
    ]);
  }
  return { ok: true };
});

export const listarContatosDirect = onCall({ region: "us-central1", cors: true }, async (request) => {
  if (!request.auth || !String(request.auth.token.email || "").toLowerCase().endsWith("@pensi.com.br")) {
    throw new HttpsError("permission-denied", "Ãƒâ€° necessÃƒÂ¡ria uma conta institucional.");
  }
  await aplicarRateLimit("direct-contacts", request.auth.uid, 30, 60 * 1000);
  const ativo = normalizar(request.data?.perfilAtivo);
  const meuSnap = await db.collection("users").doc(request.auth.uid).get();
  if (!meuSnap.exists) throw new HttpsError("failed-precondition", "Seu perfil ainda nÃƒÂ£o foi criado.");
  const meuPerfil = meuSnap.data();
  const meusCargos = cargosDoPerfil(meuPerfil);
  if (!meusCargos.includes(ativo)) throw new HttpsError("permission-denied", "O perfil ativo nÃƒÂ£o pertence ÃƒÂ  sua conta.");
  const minhasUnidades = new Set(ativo === "regional" ? unidadesComandadas(meuPerfil) : unidadesDoPerfil(meuPerfil));
  const snap = await db.collection("users").get();
  const contatos = [];
  for (const item of snap.docs) {
    if (item.id === request.auth.uid) continue;
    const perfil = item.data();
    const cargos = cargosDoPerfil(perfil);
    const unidadesAlvo = new Set(cargos.includes("regional") ? unidadesComandadas(perfil) : unidadesDoPerfil(perfil));
    const escopoCompartilhado = [...minhasUnidades].some((unidade) => unidadesAlvo.has(unidade));
    let permitido = false;
    if (["admin", "administrador", "nucleo"].includes(ativo)) permitido = true;
    else if (ativo === "professor") {
      permitido = !cargos.some((cargo) => ["admin", "administrador", "professor"].includes(cargo))
        && (cargos.includes("nucleo") || ((cargos.includes("regional") || cargos.some((cargo) => ["diretor", "direcao", "coordenador"].includes(cargo))) && escopoCompartilhado));
    } else if (ativo === "regional") {
      permitido = !cargos.some((cargo) => ["admin", "administrador", "regional"].includes(cargo))
        && (cargos.includes("nucleo") || (cargos.some((cargo) => ["diretor", "direcao", "coordenador", "professor"].includes(cargo)) && escopoCompartilhado));
    } else if (["diretor", "direcao", "coordenador"].includes(ativo)) {
      permitido = !cargos.some((cargo) => ["admin", "administrador"].includes(cargo))
        && (cargos.includes("nucleo") || (cargos.includes("regional") ? escopoCompartilhado : (cargos.some((cargo) => ["diretor", "direcao", "coordenador", "professor"].includes(cargo)) && escopoCompartilhado)));
    }
    if (!permitido) continue;
    contatos.push({
      id: item.id,
      nome: perfil.nome || perfil.email || "Pessoa",
      email: perfil.email || "",
      cargos,
      unidade: perfil.unidade || "",
      unidadesComando: perfil.unidadesComando || [],
      disciplinas: perfil.disciplinas || [],
      turmas: perfil.turmas || "",
      unidadesInativas: perfil.unidadesInativas || [],
      criadoEm: perfil.criadoEm || null,
      photoURL: perfil.photoURL || perfil.fotoURL || perfil.photoUrl || perfil.avatarURL || perfil.imagem || "",
    });
  }
  return { contacts: contatos };
});

function dataLocalString(data) {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(data);
  const valores = Object.fromEntries(partes.map((parte) => [parte.type, parte.value]));
  return `${valores.year}-${valores.month}-${valores.day}`;
}

function obterLimiteDePendencias(hoje = new Date()) {
  const data = new Date(`${dataLocalString(hoje)}T12:00:00Z`);
  const diasDesdeSabado = (data.getDay() + 1) % 7;
  data.setUTCDate(data.getUTCDate() - diasDesdeSabado);
  return dataLocalString(data);
}

function unidadesDoProfessor(professor) {
  const unidadeCampo = Array.isArray(professor.unidade) ? professor.unidade : String(professor.unidade || "").split(",");
  const unidadesTurmas = [];
  const lerUnidadesTurmas = (turmas) => {
    if (Array.isArray(turmas)) {
      for (const item of turmas) {
        if (typeof item === "string") lerUnidadesTurmas(item);
        else if (item && typeof item === "object") {
          const unidade = item.unidade || item.unidadeNome || item.nomeUnidade;
          if (unidade) unidadesTurmas.push(unidade);
        }
      }
      return;
    }
    if (turmas && typeof turmas === "object") {
      unidadesTurmas.push(...Object.keys(turmas));
      return;
    }
    const texto = String(turmas || "").trim();
    if (texto.startsWith("{") || texto.startsWith("[")) {
      try { lerUnidadesTurmas(JSON.parse(texto)); return; } catch { /* compatibilidade com texto antigo */ }
    }
    texto.split(/[|\n]+/).forEach((bloco) => {
      const separador = bloco.indexOf(":");
      if (separador > 0) unidadesTurmas.push(bloco.slice(0, separador));
    });
  };
  lerUnidadesTurmas(professor.turmas);
  return [...new Set([...unidadeCampo, ...unidadesTurmas].map((item) => String(item || "").trim()).filter(Boolean))];
}

function dataDeCadastro(professor) {
  const criadoEm = professor.criadoEm?.toDate?.() || (professor.criadoEm ? new Date(professor.criadoEm) : new Date(0));
  return Number.isNaN(criadoEm.getTime()) ? "1970-01-01" : dataLocalString(criadoEm);
}

function checkValido(check) {
  const status = normalizar(check.status);
  const tipo = normalizar(check.tipo);
  if (tipo === "justificativa" && check.decisaoJustificativa !== "aprovada") return false;
  return !["cancelado", "cancelada"].includes(status)
    && (status === "pendente" || status === "justificado" || tipo === "justificativa"
      || ["concluido", "concluida", "realizado", "realizada", "feito", "feita"].includes(status));
}

function checkEhJustificado(check) {
  return normalizar(check.tipo) === "justificativa"
    ? normalizar(check.decisaoJustificativa) === "aprovada"
    : normalizar(check.status) === "justificado";
}

function excecaoAbrangeDiaUnidade(excecao, dia, unidade) {
  const inicio = String(excecao.dataInicio || "").slice(0, 10);
  const fim = String(excecao.dataFim || excecao.dataInicio || "").slice(0, 10);
  if (!inicio || !fim || dia < inicio || dia > fim) return false;
  return !excecao.unidade || normalizar(excecao.unidade) === normalizar(unidade);
}

async function consultarProfessoresPendentes() {
  const [usuariosSnap, checksSnap, calendariosSnap] = await Promise.all([
    db.collection("users").get(),
    db.collection("checks").get(),
    db.collection("calendarios").get(),
  ]);
  const calendario = calendariosSnap.docs[0]?.data();
  if (!calendario?.inicio || !calendario?.fim) return [];
  const inicio = new Date(`${String(calendario.inicio).slice(0, 10)}T12:00:00`);
  const fim = new Date(`${String(calendario.fim).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(inicio.getTime()) || Number.isNaN(fim.getTime())) return [];

  const checks = checksSnap.docs.map((snapshot) => snapshot.data()).filter(checkValido);
  const excecoes = Array.isArray(calendario.excecoes) ? calendario.excecoes : [];
  const limite = obterLimiteDePendencias();
  const professores = [];

  for (const snapshot of usuariosSnap.docs) {
    const professor = snapshot.data();
    const email = String(professor.email || "").trim();
    if (!ehProfessor(professor) || !(professor.disciplinas || []).length || !/^[^\s@]+@gmail\.com$/i.test(email)) continue;

    const unidadesInativas = new Set((professor.unidadesInativas || []).map(normalizar));
    const unidades = unidadesDoProfessor(professor).filter((unidade) => !unidadesInativas.has(normalizar(unidade)));
    const cadastro = dataDeCadastro(professor);
    let quantidadePendencias = 0;
    const data = new Date(inicio);

    while (data <= fim) {
      const dia = dataLocalString(data);
      if (dia >= cadastro && dia <= limite && data.getDay() !== 0 && data.getDay() !== 6) {
        for (const unidade of unidades) {
          const temRegistro = checks.some((check) => {
            if (!check.dataReal || check.dataReal !== dia || normalizar(check.unidade) !== normalizar(unidade)) return false;
            return check.professorUid ? check.professorUid === snapshot.id : normalizar(check.professorEmail) === normalizar(email);
          });
          const emExcecao = excecoes.some((excecao) => excecaoAbrangeDiaUnidade(excecao, dia, unidade));
          if (!temRegistro && !emExcecao) quantidadePendencias++;
        }
      }
      data.setDate(data.getDate() + 1);
    }

    if (quantidadePendencias > 0) {
      professores.push({ id: snapshot.id, nome: professor.nome || email, email, quantidadePendencias });
    }
  }

  return professores.sort((a, b) => b.quantidadePendencias - a.quantidadePendencias || a.nome.localeCompare(b.nome, "pt-BR"));
}

function oauthClient() {
  return new google.auth.OAuth2(googleClientId.value(), googleClientSecret.value(), GOOGLE_REDIRECT_URI);
}

function secretVersionName(secretId) {
  const projectId = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || "sincronismo-digital-pensi";
  return `projects/${projectId}/secrets/${secretId}/versions/latest`;
}

async function lerRefreshToken() {
  const [version] = await secrets.accessSecretVersion({ name: secretVersionName(GOOGLE_REFRESH_TOKEN_SECRET) });
  const token = version.payload?.data?.toString("utf8");
  if (!token) throw new Error("GOOGLE_REFRESH_TOKEN nÃƒÂ£o estÃƒÂ¡ configurado no Secret Manager.");
  return token;
}

function mimeBase64Url({ from, to, subject, text }) {
  const assunto = `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`;
  const mime = [
    `From: Sincronismo PedagÃƒÂ³gico <${from}>`,
    `To: ${to}`,
    `Subject: ${assunto}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(text, "utf8").toString("base64").replace(/.{1,76}/g, "$&\r\n"),
  ].join("\r\n");
  return Buffer.from(mime, "utf8").toString("base64url");
}

export const listarProfessoresPendentesEmail = onCall({ region: "us-central1" }, async (request) => {
  const uid = exigirAdminOuNucleo(request);
  await aplicarRateLimit("email-pending-list", uid, 20, 60 * 60 * 1000);
  await obterPerfilGestor(uid);
  try {
    return { professors: await consultarProfessoresPendentes() };
  } catch (error) {
    console.error("Falha ao consultar pendÃƒÂªncias para e-mail:", error?.code || "erro Firestore");
    throw new HttpsError("internal", "NÃƒÂ£o foi possÃƒÂ­vel consultar os professores pendentes.");
  }
});

export const iniciarAutorizacaoGmail = onCall({ region: "us-central1" }, async (request) => {
  const uid = exigirAdminOuNucleo(request);
  await aplicarRateLimit("gmail-oauth-start", uid, 5, 60 * 60 * 1000);
  await obterPerfilGestor(uid);
  const state = randomBytes(32).toString("base64url");
  await db.collection("gmail_oauth_states").doc(state).set({
    uid,
    createdAt: Timestamp.now(),
    used: false,
  });
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", googleClientId.value());
  url.searchParams.set("redirect_uri", GOOGLE_REDIRECT_URI);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GOOGLE_SCOPE);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", state);
  return { authorizationUrl: url.toString() };
});

export const gmailOAuthCallback = onRequest(
  { region: "us-central1", secrets: [googleClientSecret], timeoutSeconds: 60 },
  async (request, response) => {
    try {
      await aplicarRateLimit("gmail-oauth-callback-ip", String(request.ip || "desconhecido"), 30, 10 * 60 * 1000);
    } catch (error) {
      if (error instanceof HttpsError && error.code === "resource-exhausted") return response.status(429).send("Muitas tentativas. Tente novamente mais tarde.");
      throw error;
    }
    const state = String(request.query.state || "");
    const code = String(request.query.code || "");
    if (request.query.error) {
      if (state) await db.collection("gmail_oauth_states").doc(state).delete().catch(() => {});
      return response.status(400).send("A autorizaÃƒÂ§ÃƒÂ£o do Gmail foi cancelada. Volte ao Sincronismo PedagÃƒÂ³gico e tente novamente.");
    }
    if (!state || !code) return response.status(400).send("Callback OAuth invÃƒÂ¡lido: faltam o cÃƒÂ³digo ou o state.");

    const stateRef = db.collection("gmail_oauth_states").doc(state);
    try {
      const autorizado = await db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(stateRef);
        if (!snapshot.exists) return false;
        const valor = snapshot.data();
        const idade = Date.now() - valor.createdAt?.toDate?.().getTime();
        if (valor.used || !Number.isFinite(idade) || idade < 0 || idade > OAUTH_STATE_TTL_MS) return false;
        const gestor = await transaction.get(db.collection("users").doc(valor.uid));
        if (!gestor.exists || !podeAdministrar(gestor.data())) return false;
        transaction.update(stateRef, { used: true, usedAt: FieldValue.serverTimestamp() });
        return true;
      });
      if (!autorizado) return response.status(400).send("A autorizaÃƒÂ§ÃƒÂ£o expirou ou nÃƒÂ£o ÃƒÂ© vÃƒÂ¡lida. Inicie a conexÃƒÂ£o do Gmail novamente no sistema.");

      const oauth = oauthClient();
      const { tokens } = await oauth.getToken(code);
      if (!tokens.refresh_token) return response.status(400).send("O Google nÃƒÂ£o retornou um refresh token. Inicie novamente e aceite a tela de consentimento.");

      await secrets.addSecretVersion({
        parent: secretVersionName(GOOGLE_REFRESH_TOKEN_SECRET).replace(/\/versions\/latest$/, ""),
        payload: { data: Buffer.from(tokens.refresh_token, "utf8") },
      });
      await stateRef.delete();
      return response.status(200).send("Conta Gmail conectada com seguranÃƒÂ§a. VocÃƒÂª pode fechar esta pÃƒÂ¡gina e voltar ao Sincronismo PedagÃƒÂ³gico.");
    } catch (error) {
      console.error("Falha no callback OAuth Gmail:", error?.code || "erro OAuth/Secret Manager");
      return response.status(500).send("NÃƒÂ£o foi possÃƒÂ­vel concluir a conexÃƒÂ£o. Verifique a configuraÃƒÂ§ÃƒÂ£o OAuth e as permissÃƒÂµes do Secret Manager.");
    }
  }
);

async function reservarEnvio(ref, dados) {
  return db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (snapshot.exists) {
      const atual = snapshot.data();
      const idade = Date.now() - atual.updatedAt?.toDate?.().getTime();
      if (atual.status === "sent") return "duplicate";
      if (atual.status === "sending" && Number.isFinite(idade) && idade < DELIVERY_LOCK_TTL_MS) return "in_progress";
      transaction.update(ref, { ...dados, status: "sending", attempts: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() });
      return "reserved";
    }
    transaction.create(ref, { ...dados, status: "sending", attempts: 1, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    return "reserved";
  });
}

export const enviarLembretesEmail = onCall(
  { region: "us-central1", secrets: [googleClientSecret], timeoutSeconds: 300, memory: "512MiB" },
  async (request) => {
    const senderUid = exigirAdminOuNucleo(request);
    await aplicarRateLimit("email-reminders", senderUid, 5, 10 * 60 * 1000);
    const gestor = await obterPerfilGestor(senderUid);
    const recipientUids = [...new Set(Array.isArray(request.data?.recipientUids) ? request.data.recipientUids.filter((uid) => typeof uid === "string") : [])];
    const requestId = String(request.data?.requestId || "");
    const subject = String(request.data?.subject || "").trim().slice(0, 150);
    const text = String(request.data?.text || "").trim();
    if (!/^[\da-f-]{36}$/i.test(requestId)) throw new HttpsError("invalid-argument", "Identificador de envio invÃƒÂ¡lido.");
    if (!recipientUids.length || recipientUids.length > 100) throw new HttpsError("invalid-argument", "Selecione de 1 a 100 professores.");
    if (!subject || !text || text.length > 2000) throw new HttpsError("invalid-argument", "Assunto ou mensagem invÃƒÂ¡lidos.");

    let pendentes;
    try {
      pendentes = await consultarProfessoresPendentes();
    } catch (error) {
      console.error("Falha ao revalidar pendÃƒÂªncias antes do envio:", error?.code || "erro Firestore");
      throw new HttpsError("internal", "NÃƒÂ£o foi possÃƒÂ­vel revalidar as pendÃƒÂªncias antes do envio.");
    }
    const pendentesPorId = new Map(pendentes.map((professor) => [professor.id, professor]));

    const oauth = oauthClient();
    try {
      oauth.setCredentials({ refresh_token: await lerRefreshToken() });
    } catch (error) {
      console.error("Refresh token Gmail indisponÃƒÂ­vel:", error?.code || "secret ausente");
      throw new HttpsError("failed-precondition", "A conta Gmail ainda nÃƒÂ£o foi conectada.");
    }
    const gmail = google.gmail({ version: "v1", auth: oauth });
    let remetente;
    try {
      const profile = await gmail.users.getProfile({ userId: "me" });
      remetente = String(profile.data.emailAddress || "");
      if (!remetente) throw new Error("mailbox missing");
    } catch (error) {
      console.error("Falha na autenticaÃƒÂ§ÃƒÂ£o Gmail API:", error?.code || "erro OAuth");
      throw new HttpsError("failed-precondition", "A conta Gmail ainda nÃƒÂ£o foi conectada ou a autorizaÃƒÂ§ÃƒÂ£o expirou.");
    }

    const results = [];
    const timeBucket = Math.floor(Date.now() / DELIVERY_LOCK_TTL_MS);
    for (const recipientUid of recipientUids) {
      if (!pendentesPorId.has(recipientUid)) {
        results.push({ uid: recipientUid, status: "no_longer_pending", message: "Not pending." });
        continue;
      }
      try {
        await aplicarRateLimit("email-reminder-recipient", recipientUid, 3, 24 * 60 * 60 * 1000);
      } catch (error) {
        if (error instanceof HttpsError && error.code === "resource-exhausted") {
          results.push({ uid: recipientUid, status: "rate_limited", message: "Este professor jÃƒÂ¡ recebeu o limite diÃƒÂ¡rio de lembretes." });
          continue;
        }
        throw error;
      }
      const professor = pendentesPorId.get(recipientUid);
      if (!professor) {
        results.push({ uid: recipientUid, status: "no_longer_pending", message: "NÃƒÂ£o consta mais como pendente." });
        continue;
      }

      const messageHash = createHash("sha256").update(text).digest("hex");
      const deliveryId = createHash("sha256").update(`${senderUid}:${recipientUid}:${subject}:${messageHash}:${timeBucket}`).digest("hex");
      const deliveryRef = db.collection("email_reminder_deliveries").doc(deliveryId);
      const baseLog = {
        requestId,
        senderUid,
        senderName: gestor.nome || request.auth.token.name || "Admin/NÃƒÂºcleo",
        recipientUid,
        recipientEmail: professor.email,
        recipientName: professor.nome,
        subject,
        messageHash,
      };
      let reserva;
      try {
        reserva = await reservarEnvio(deliveryRef, baseLog);
      } catch (error) {
        console.error("Falha ao registrar reserva de envio:", error?.code || "erro Firestore");
        results.push({ uid: recipientUid, nome: professor.nome, email: professor.email, status: "failed", message: "Falha ao registrar o envio." });
        continue;
      }
      if (reserva !== "reserved") {
        results.push({ uid: recipientUid, nome: professor.nome, email: professor.email, status: reserva, message: reserva === "duplicate" ? "Este envio jÃƒÂ¡ foi concluÃƒÂ­do." : "Este envio jÃƒÂ¡ estÃƒÂ¡ em andamento." });
        continue;
      }

      const raw = mimeBase64Url({ from: remetente, to: professor.email, subject, text });
      let sent;
      try {
        sent = await gmail.users.messages.send({ userId: "me", requestBody: { raw } });
      } catch (error) {
        const code = String(error?.code || error?.response?.status || "gmail_api_error").slice(0, 80);
        await deliveryRef.update({ status: "failed", errorCode: code, failedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }).catch((logError) => {
          console.error("NÃƒÂ£o foi possÃƒÂ­vel registrar a falha do e-mail:", logError?.code || "erro Firestore");
        });
        results.push({ uid: recipientUid, nome: professor.nome, email: professor.email, status: "failed", message: "O Gmail API recusou este envio." });
        continue;
      }
      try {
        await deliveryRef.update({ status: "sent", gmailMessageId: sent.data.id || null, sentAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
        results.push({ uid: recipientUid, nome: professor.nome, email: professor.email, status: "sent", message: "Enviado." });
      } catch (error) {
        console.error("E-mail enviado, mas histÃƒÂ³rico nÃƒÂ£o foi atualizado:", error?.code || "erro Firestore");
        results.push({ uid: recipientUid, nome: professor.nome, email: professor.email, status: "sent", message: "Enviado; nÃƒÂ£o foi possÃƒÂ­vel atualizar o histÃƒÂ³rico." });
      }
    }

    return { results };
  }
);

export const enviarMensagemDireta = onCall({ region: "us-central1", cors: true }, async (request) => {
  const uid = exigirAdminOuNucleo(request);
  await aplicarRateLimit("direct-message", uid, 30, 60 * 1000);
  const chatId = String(request.data?.chatId || "");
  const texto = String(request.data?.text || "").trim();
  if (!chatId || chatId.length > 160 || !texto || texto.length > 2000) throw new HttpsError("invalid-argument", "Conversa ou mensagem invÃƒÂ¡lida.");
  const chatRef = db.collection("direct_chats").doc(chatId);
  const mensagemRef = chatRef.collection("messages").doc();
  await db.runTransaction(async (tx) => {
    const chat = await tx.get(chatRef);
    if (!chat.exists || !Array.isArray(chat.data().participants) || !chat.data().participants.includes(uid)) throw new HttpsError("permission-denied", "VocÃƒÂª nÃƒÂ£o participa desta conversa.");
    const perfilSnap = await tx.get(db.collection("users").doc(uid));
    const nome = perfilSnap.exists ? perfilSnap.data().nome || request.auth.token.name || "UsuÃƒÂ¡rio" : request.auth.token.name || "UsuÃƒÂ¡rio";
    tx.create(mensagemRef, { senderUid: uid, senderName: nome, text: texto, createdAt: FieldValue.serverTimestamp() });
    tx.update(chatRef, { lastMessage: texto, updatedAt: FieldValue.serverTimestamp() });
  });
  return { ok: true, id: mensagemRef.id };
});

export const apagarConversaDirect = onCall({ region: "us-central1", cors: true }, async (request) => {
  if (!request.auth || !String(request.auth.token.email || "").toLowerCase().endsWith("@pensi.com.br")) {
    throw new HttpsError("unauthenticated", "Entre na sua conta institucional para continuar.");
  }
  const chatId = String(request.data?.chatId || "").trim();
  if (!chatId || chatId.includes("/")) throw new HttpsError("invalid-argument", "Conversa inválida.");
  const chatRef = db.collection("direct_chats").doc(chatId);
  const chatSnap = await chatRef.get();
  if (!chatSnap.exists) return { ok: true };
  if (!Array.isArray(chatSnap.data().participants) || !chatSnap.data().participants.includes(request.auth.uid)) {
    throw new HttpsError("permission-denied", "Você não pode apagar esta conversa.");
  }
  await db.recursiveDelete(chatRef);
  return { ok: true };
});

export const enviarLembretesPrivadosDirect = onCall({ region: "us-central1", cors: true }, async (request) => {
  const uid = exigirAdminOuNucleo(request);
  await obterPerfilGestor(uid);
  await aplicarRateLimit("direct-reminder-batch", uid, 3, 10 * 60 * 1000);
  const destinatarios = [...new Set(Array.isArray(request.data?.recipientUids) ? request.data.recipientUids.filter((id) => typeof id === "string" && id !== uid) : [])];
  const texto = String(request.data?.text || "").trim();
  if (!destinatarios.length || destinatarios.length > 50 || !texto || texto.length > 2000) throw new HttpsError("invalid-argument", "Envie para 1 a 50 destinatÃƒÂ¡rios e use mensagem de atÃƒÂ© 2000 caracteres.");
  const gestorSnap = await db.collection("users").doc(uid).get();
  const nomeGestor = gestorSnap.data()?.nome || request.auth.token.name || "GestÃƒÂ£o";
  let enviados = 0;
  for (let inicio = 0; inicio < destinatarios.length; inicio += 20) {
    const lote = destinatarios.slice(inicio, inicio + 20);
    const batch = db.batch();
    for (const destinoUid of lote) {
      const destinoSnap = await db.collection("users").doc(destinoUid).get();
      if (!destinoSnap.exists || !ehProfessor(destinoSnap.data())) continue;
      try { await aplicarRateLimit("direct-reminder-recipient", destinoUid, 3, 24 * 60 * 60 * 1000); } catch (error) { if (error instanceof HttpsError && error.code === "resource-exhausted") continue; throw error; }
      const chatId = `lembrete__${[uid, destinoUid].sort().join("__")}`;
      const chatRef = db.collection("direct_chats").doc(chatId);
      const msgRef = chatRef.collection("messages").doc();
      batch.set(chatRef, { participants: [uid, destinoUid].sort(), names: { [uid]: nomeGestor, [destinoUid]: destinoSnap.data().nome || destinoSnap.data().email || "Professor" }, updatedAt: FieldValue.serverTimestamp(), lastMessage: texto, isReminder: true, persistent: true }, { merge: true });
      batch.create(msgRef, { senderUid: uid, text: texto, createdAt: FieldValue.serverTimestamp() });
      enviados++;
    }
    await batch.commit();
  }
  return { ok: true, enviados, ignoradosPorLimite: destinatarios.length - enviados };
});

export const adicionarComentarioCheck = onCall({ region: "us-central1", cors: true }, async (request) => {
  const uid = exigirAdminOuNucleo(request);
  await aplicarRateLimit("check-comment", uid, 20, 60 * 1000);
  const checkId = String(request.data?.checkId || "");
  const texto = String(request.data?.text || "").trim();
  if (!checkId || checkId.length > 150 || !texto || texto.length > 1000) throw new HttpsError("invalid-argument", "ComentÃƒÂ¡rio invÃƒÂ¡lido (mÃƒÂ¡ximo de 1000 caracteres).");
  const [checkSnap, perfilSnap] = await Promise.all([db.collection("checks").doc(checkId).get(), db.collection("users").doc(uid).get()]);
  if (!checkSnap.exists || !perfilSnap.exists) throw new HttpsError("not-found", "Registro nÃƒÂ£o encontrado.");
  const check = checkSnap.data();
  const perfil = perfilSnap.data();
  const cargos = cargosDoPerfil(perfil);
  const unidade = normalizar(check.unidade);
  const permitido = check.professorUid === uid
    || cargos.some((cargo) => ["admin", "administrador", "nucleo"].includes(cargo))
    || (cargos.includes("regional") && unidadesComandadas(perfil).includes(unidade))
    || (cargos.some((cargo) => ["diretor", "direcao", "coordenador"].includes(cargo)) && String(perfil.unidade || "").split(",").map(normalizar).includes(unidade));
  if (!permitido) throw new HttpsError("permission-denied", "VocÃƒÂª nÃƒÂ£o pode comentar neste registro.");
  const nome = perfil.nome || request.auth.token.name || request.auth.token.email?.split("@")[0] || "UsuÃƒÂ¡rio";
  const ref = await db.collection("checks").doc(checkId).collection("comentarios").add({ texto, autorUid: uid, autorNome: nome, criadoEm: FieldValue.serverTimestamp() });
  return { ok: true, id: ref.id, autorNome: nome };
});

function umMesAntes(data) {
  const limite = new Date(data);
  const diaOriginal = limite.getDate();
  limite.setDate(1);
  limite.setMonth(limite.getMonth() - 1);
  const ultimoDiaDoMes = new Date(limite.getFullYear(), limite.getMonth() + 1, 0).getDate();
  limite.setDate(Math.min(diaOriginal, ultimoDiaDoMes));
  return limite;
}

export const removerConversasInativas = onSchedule(
  { schedule: "every day 03:00", timeZone: "America/Sao_Paulo" },
  async () => {
    const limite = Timestamp.fromDate(umMesAntes(new Date()));
    const antigas = await db.collection("direct_chats").where("updatedAt", "<", limite).get();

    for (const conversa of antigas.docs) {
      if (conversa.data().persistent === true || conversa.data().isReminderGroup === true) continue;
      await db.recursiveDelete(conversa.ref);
    }

    const estadosExpirados = await db.collection("gmail_oauth_states")
      .where("createdAt", "<", Timestamp.fromDate(new Date(Date.now() - 24 * 60 * 60 * 1000)))
      .limit(400)
      .get();
    if (!estadosExpirados.empty) {
      const batch = db.batch();
      estadosExpirados.docs.forEach((estado) => batch.delete(estado.ref));
      await batch.commit();
    }

    const limitesExpirados = await db.collection(RATE_LIMIT_COLLECTION)
      .where("expiresAt", "<", Timestamp.now())
      .limit(400)
      .get();
    if (!limitesExpirados.empty) {
      const batch = db.batch();
      limitesExpirados.docs.forEach((limiteRate) => batch.delete(limiteRate.ref));
      await batch.commit();
    }

    const ticketsExpirados = await db.collection(CPF_VERIFICATION_COLLECTION)
      .where("expiresAt", "<", Timestamp.now())
      .limit(400)
      .get();
    if (!ticketsExpirados.empty) {
      const batch = db.batch();
      ticketsExpirados.docs.forEach((ticket) => batch.delete(ticket.ref));
      await batch.commit();
    }
  }
);

export const verificarCpfPreCadastro = onCall({ region: "us-central1", cors: true }, async (request) => {
  const ip = String(request.rawRequest?.ip || "desconhecido");
  const ipHash = sha256(ip);

  await verificarSemBloqueioFalha("cpf-check-fail-ip-15m", ip, 5);
  await verificarSemBloqueioFalha("cpf-check-fail-ip-24h", ip, 15);
  await aplicarRateLimit("cpf-check-ip-burst", ip, 5, 60 * 1000);
  await aplicarRateLimit("cpf-check-ip-window", ip, 15, 15 * 60 * 1000);

  const cpf = normalizarCPF(request.data?.cpf);
  if (!validarCPF(cpf)) {
    await aplicarRateLimit("cpf-check-fail-ip-15m", ip, 5, 15 * 60 * 1000).catch(() => {});
    await aplicarRateLimit("cpf-check-fail-ip-24h", ip, 15, 24 * 60 * 60 * 1000).catch(() => {});
    throw new HttpsError("invalid-argument", "O CPF informado é inválido.");
  }

  const cpfHash = sha256(cpf);
  await aplicarRateLimit("cpf-check-cpf-15m", cpfHash, 5, 15 * 60 * 1000);
  await aplicarRateLimit("cpf-check-cpf-24h", cpfHash, 10, 24 * 60 * 60 * 1000);

  const nonce = randomBytes(24).toString("base64url");
  const nonceHash = sha256(nonce);
  const expMs = Date.now() + CPF_TICKET_TTL_MS;

  const autorizado = await db.runTransaction(async (tx) => {
    const cpfSnap = await tx.get(db.collection("cpfs").doc(cpf));
    if (!cpfSnap.exists) return false;
    const dados = cpfSnap.data();
    if (dados.origem !== "cadastro-cpf" || dados.uid) return false;

    tx.create(db.collection(CPF_VERIFICATION_COLLECTION).doc(nonceHash), {
      cpfHash,
      ipHash,
      createdAt: FieldValue.serverTimestamp(),
      expiresAt: Timestamp.fromMillis(expMs),
      used: false,
    });
    return true;
  });

  if (!autorizado) {
    await aplicarRateLimit("cpf-check-fail-ip-15m", ip, 5, 15 * 60 * 1000).catch(() => {});
    await aplicarRateLimit("cpf-check-fail-ip-24h", ip, 15, 24 * 60 * 60 * 1000).catch(() => {});
    throw new HttpsError(
      "permission-denied",
      "CPF não autorizado ou já vinculado a uma conta. Confira os dígitos ou procure a administração."
    );
  }

  return { ok: true, verificationNonce: nonce, expiresAt: expMs };
});

export const vincularCpfCadastro = onCall({ region: "us-central1", cors: true }, async (request) => {
  if (!request.auth || !String(request.auth.token.email || "").toLowerCase().endsWith("@pensi.com.br")) {
    throw new HttpsError("permission-denied", "É necessária uma conta institucional @pensi.com.br.");
  }

  const uid = request.auth.uid;
  const ip = String(request.rawRequest?.ip || "desconhecido");
  await aplicarRateLimit("cpf-link-uid", uid, 5, 10 * 60 * 1000);
  await aplicarRateLimit("cpf-link-ip", ip, 15, 10 * 60 * 1000);

  const cpf = normalizarCPF(request.data?.cpf);
  if (!validarCPF(cpf)) {
    throw new HttpsError("invalid-argument", "O CPF informado é inválido.");
  }

  const verificationNonce = String(request.data?.verificationNonce || "").trim();
  const nonceHash = verificationNonce ? sha256(verificationNonce) : null;
  const cpfHash = sha256(cpf);

  await db.runTransaction(async (tx) => {
    const cpfRef = db.collection("cpfs").doc(cpf);
    const userRef = db.collection("users").doc(uid);
    const ticketRef = nonceHash ? db.collection(CPF_VERIFICATION_COLLECTION).doc(nonceHash) : null;

    const [cpfSnap, userSnap, ticketSnap] = await Promise.all([
      tx.get(cpfRef),
      tx.get(userRef),
      ticketRef ? tx.get(ticketRef) : Promise.resolve(null),
    ]);

    if (ticketRef) {
      if (!ticketSnap?.exists) throw new HttpsError("permission-denied", "Validação de CPF não encontrada.");
      const t = ticketSnap.data();
      if (t.used === true) throw new HttpsError("permission-denied", "Esta validação de CPF já foi utilizada.");
      if ((t.expiresAt?.toMillis?.() || 0) < Date.now()) {
        throw new HttpsError("deadline-exceeded", "Sua validação de CPF expirou. Valide novamente.");
      }
      if (t.cpfHash !== cpfHash) throw new HttpsError("permission-denied", "CPF divergente da validação.");
    }

    if (!userSnap.exists) throw new HttpsError("failed-precondition", "Perfil do usuário não encontrado.");
    if (!cpfSnap.exists) throw new HttpsError("permission-denied", "CPF não autorizado para cadastro.");

    const dadosCpf = cpfSnap.data();
    if (dadosCpf.origem !== "cadastro-cpf") throw new HttpsError("permission-denied", "CPF não liberado.");
    if (dadosCpf.uid && dadosCpf.uid !== uid) throw new HttpsError("already-exists", "Este CPF já está vinculado a outra conta.");

    tx.update(userRef, { cpf, cpfVinculado: true, atualizadoEm: FieldValue.serverTimestamp() });
    tx.update(cpfRef, { uid, origem: "pre-cadastro-vinculado", atualizadoEm: FieldValue.serverTimestamp() });
    if (ticketRef) tx.update(ticketRef, { used: true, usedByUid: uid, usedAt: FieldValue.serverTimestamp() });
  });

  return { ok: true, cpf, uid };
});
