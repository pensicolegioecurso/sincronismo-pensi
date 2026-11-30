import { createHash, randomBytes } from "node:crypto";
import { initializeApp } from "firebase-admin/app";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import { FieldValue, Timestamp, getFirestore } from "firebase-admin/firestore";
import { SecretManagerServiceClient } from "@google-cloud/secret-manager";
import { defineSecret, defineString } from "firebase-functions/params";
import { HttpsError, onCall, onRequest } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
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

const normalizar = (valor) => String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
const cargosDoUsuario = (usuario) => [...(Array.isArray(usuario?.cargos) ? usuario.cargos : []), usuario?.cargo].filter(Boolean).map(normalizar);
const podeAdministrar = (usuario) => cargosDoUsuario(usuario).some((cargo) => ["admin", "administrador", "nucleo"].includes(cargo));
const ehProfessor = (usuario) => cargosDoUsuario(usuario).includes("professor");

function exigirAdminOuNucleo(request) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Entre na sua conta para continuar.");
  if (!String(request.auth.token.email || "").toLowerCase().endsWith("@pensi.com.br")) {
    throw new HttpsError("permission-denied", "É necessária uma conta institucional.");
  }
  return request.auth.uid;
}

async function obterPerfilGestor(uid) {
  const snapshot = await db.collection("users").doc(uid).get();
  if (!snapshot.exists || !podeAdministrar(snapshot.data())) {
    throw new HttpsError("permission-denied", "Somente Admin ou Núcleo pode realizar esta ação.");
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

export const consultarEstadoLogin = onCall({ region: "us-central1", cors: true }, async (request) => {
  const email = String(request.data?.email || "").trim().toLowerCase();
  if (!EMAIL_INSTITUCIONAL.test(email)) return { tentativas: 0, bloqueado: false };
  try {
    const conta = await adminAuth.getUserByEmail(email);
    const perfilSnap = await db.collection("users").doc(conta.uid).get();
    if (!perfilSnap.exists || !ehProfessor(perfilSnap.data())) return { tentativas: 0, bloqueado: false };
    const perfil = perfilSnap.data();
    return { tentativas: Number(perfil.tentativasSenha || 0), bloqueado: perfil.loginBloqueado === true || conta.disabled === true };
  } catch (error) {
    if (error?.code === "auth/user-not-found") return { tentativas: 0, bloqueado: false };
    throw new HttpsError("internal", "Não foi possível consultar o acesso.");
  }
});

export const registrarFalhaLogin = onCall({ region: "us-central1", cors: true }, async (request) => {
  const email = String(request.data?.email || "").trim().toLowerCase();
  if (!EMAIL_INSTITUCIONAL.test(email)) return { tentativas: 0, bloqueado: false };
  try {
    const conta = await adminAuth.getUserByEmail(email);
    const userRef = db.collection("users").doc(conta.uid);
    const perfilSnap = await userRef.get();
    if (!perfilSnap.exists || !ehProfessor(perfilSnap.data())) return { tentativas: 0, bloqueado: false };
    if (perfilSnap.data().loginBloqueado === true || conta.disabled) return { tentativas: 5, bloqueado: true };
    const tentativas = await db.runTransaction(async (tx) => {
      const atual = await tx.get(userRef);
      if (!atual.exists || atual.data().loginBloqueado === true) return 5;
      const total = Math.min(5, Number(atual.data().tentativasSenha || 0) + 1);
      tx.update(userRef, { tentativasSenha: total, loginBloqueado: total >= 5 });
      return total;
    });
    const bloqueado = tentativas >= 5;
    if (bloqueado) await adminAuth.updateUser(conta.uid, { disabled: true });
    return { tentativas, bloqueado };
  } catch (error) {
    if (error?.code === "auth/user-not-found") return { tentativas: 0, bloqueado: false };
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Não foi possível registrar a tentativa.");
  }
});

export const limparTentativasLogin = onCall({ region: "us-central1" }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Entre novamente para continuar.");
  const userRef = db.collection("users").doc(request.auth.uid);
  const perfilSnap = await userRef.get();
  if (perfilSnap.exists && ehProfessor(perfilSnap.data())) await userRef.update({ tentativasSenha: 0, loginBloqueado: false });
  return { ok: true };
});

export const desbloquearLoginProfessor = onCall({ region: "us-central1" }, async (request) => {
  if (!request.auth || !String(request.auth.token.email || "").toLowerCase().endsWith("@pensi.com.br")) {
    throw new HttpsError("unauthenticated", "Entre na sua conta institucional para continuar.");
  }
  const gestorSnap = await db.collection("users").doc(request.auth.uid).get();
  const alvoRef = db.collection("users").doc(String(request.data?.uid || ""));
  const alvoSnap = await alvoRef.get();
  if (!gestorSnap.exists || !alvoSnap.exists || !ehProfessor(alvoSnap.data())) throw new HttpsError("not-found", "Professor não encontrado.");
  const gestor = gestorSnap.data();
  const cargosGestor = cargosDoPerfil(gestor);
  const unidadesGestor = unidadesDoPerfil(gestor);
  const unidadesAlvo = unidadesDoPerfil(alvoSnap.data());
  const pode = cargosGestor.some((cargo) => ["admin", "administrador", "nucleo"].includes(cargo))
    || (cargosGestor.some((cargo) => ["diretor", "direcao", "coordenador"].includes(cargo)) && unidadesGestor.some((unidade) => unidadesAlvo.includes(unidade)));
  if (!pode) throw new HttpsError("permission-denied", "Sem permissão para desbloquear este professor.");
  await adminAuth.updateUser(alvoSnap.id, { disabled: false });
  await alvoRef.update({ tentativasSenha: 0, loginBloqueado: false });
  return { ok: true };
});

export const listarContatosDirect = onCall({ region: "us-central1", cors: true }, async (request) => {
  if (!request.auth || !String(request.auth.token.email || "").toLowerCase().endsWith("@pensi.com.br")) {
    throw new HttpsError("permission-denied", "É necessária uma conta institucional.");
  }
  const ativo = normalizar(request.data?.perfilAtivo);
  const meuSnap = await db.collection("users").doc(request.auth.uid).get();
  if (!meuSnap.exists) throw new HttpsError("failed-precondition", "Seu perfil ainda não foi criado.");
  const meuPerfil = meuSnap.data();
  const meusCargos = cargosDoPerfil(meuPerfil);
  if (!meusCargos.includes(ativo)) throw new HttpsError("permission-denied", "O perfil ativo não pertence à sua conta.");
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
  if (!token) throw new Error("GOOGLE_REFRESH_TOKEN não está configurado no Secret Manager.");
  return token;
}

function mimeBase64Url({ from, to, subject, text }) {
  const assunto = `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`;
  const mime = [
    `From: Sincronismo Pedagógico <${from}>`,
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
  await obterPerfilGestor(uid);
  try {
    return { professors: await consultarProfessoresPendentes() };
  } catch (error) {
    console.error("Falha ao consultar pendências para e-mail:", error?.code || "erro Firestore");
    throw new HttpsError("internal", "Não foi possível consultar os professores pendentes.");
  }
});

export const iniciarAutorizacaoGmail = onCall({ region: "us-central1" }, async (request) => {
  const uid = exigirAdminOuNucleo(request);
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
    const state = String(request.query.state || "");
    const code = String(request.query.code || "");
    if (request.query.error) {
      if (state) await db.collection("gmail_oauth_states").doc(state).delete().catch(() => {});
      return response.status(400).send("A autorização do Gmail foi cancelada. Volte ao Sincronismo Pedagógico e tente novamente.");
    }
    if (!state || !code) return response.status(400).send("Callback OAuth inválido: faltam o código ou o state.");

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
      if (!autorizado) return response.status(400).send("A autorização expirou ou não é válida. Inicie a conexão do Gmail novamente no sistema.");

      const oauth = oauthClient();
      const { tokens } = await oauth.getToken(code);
      if (!tokens.refresh_token) return response.status(400).send("O Google não retornou um refresh token. Inicie novamente e aceite a tela de consentimento.");

      await secrets.addSecretVersion({
        parent: secretVersionName(GOOGLE_REFRESH_TOKEN_SECRET).replace(/\/versions\/latest$/, ""),
        payload: { data: Buffer.from(tokens.refresh_token, "utf8") },
      });
      await stateRef.delete();
      return response.status(200).send("Conta Gmail conectada com segurança. Você pode fechar esta página e voltar ao Sincronismo Pedagógico.");
    } catch (error) {
      console.error("Falha no callback OAuth Gmail:", error?.code || "erro OAuth/Secret Manager");
      return response.status(500).send("Não foi possível concluir a conexão. Verifique a configuração OAuth e as permissões do Secret Manager.");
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
    const gestor = await obterPerfilGestor(senderUid);
    const recipientUids = [...new Set(Array.isArray(request.data?.recipientUids) ? request.data.recipientUids.filter((uid) => typeof uid === "string") : [])];
    const requestId = String(request.data?.requestId || "");
    const subject = String(request.data?.subject || "").trim().slice(0, 150);
    const text = String(request.data?.text || "").trim();
    if (!/^[\da-f-]{36}$/i.test(requestId)) throw new HttpsError("invalid-argument", "Identificador de envio inválido.");
    if (!recipientUids.length || recipientUids.length > 100) throw new HttpsError("invalid-argument", "Selecione de 1 a 100 professores.");
    if (!subject || !text || text.length > 2000) throw new HttpsError("invalid-argument", "Assunto ou mensagem inválidos.");

    let pendentes;
    try {
      pendentes = await consultarProfessoresPendentes();
    } catch (error) {
      console.error("Falha ao revalidar pendências antes do envio:", error?.code || "erro Firestore");
      throw new HttpsError("internal", "Não foi possível revalidar as pendências antes do envio.");
    }
    const pendentesPorId = new Map(pendentes.map((professor) => [professor.id, professor]));

    const oauth = oauthClient();
    try {
      oauth.setCredentials({ refresh_token: await lerRefreshToken() });
    } catch (error) {
      console.error("Refresh token Gmail indisponível:", error?.code || "secret ausente");
      throw new HttpsError("failed-precondition", "A conta Gmail ainda não foi conectada.");
    }
    const gmail = google.gmail({ version: "v1", auth: oauth });
    let remetente;
    try {
      const profile = await gmail.users.getProfile({ userId: "me" });
      remetente = String(profile.data.emailAddress || "");
      if (!remetente) throw new Error("mailbox missing");
    } catch (error) {
      console.error("Falha na autenticação Gmail API:", error?.code || "erro OAuth");
      throw new HttpsError("failed-precondition", "A conta Gmail ainda não foi conectada ou a autorização expirou.");
    }

    const results = [];
    const timeBucket = Math.floor(Date.now() / DELIVERY_LOCK_TTL_MS);
    for (const recipientUid of recipientUids) {
      const professor = pendentesPorId.get(recipientUid);
      if (!professor) {
        results.push({ uid: recipientUid, status: "no_longer_pending", message: "Não consta mais como pendente." });
        continue;
      }

      const messageHash = createHash("sha256").update(text).digest("hex");
      const deliveryId = createHash("sha256").update(`${senderUid}:${recipientUid}:${subject}:${messageHash}:${timeBucket}`).digest("hex");
      const deliveryRef = db.collection("email_reminder_deliveries").doc(deliveryId);
      const baseLog = {
        requestId,
        senderUid,
        senderName: gestor.nome || request.auth.token.name || "Admin/Núcleo",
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
        results.push({ uid: recipientUid, nome: professor.nome, email: professor.email, status: reserva, message: reserva === "duplicate" ? "Este envio já foi concluído." : "Este envio já está em andamento." });
        continue;
      }

      const raw = mimeBase64Url({ from: remetente, to: professor.email, subject, text });
      let sent;
      try {
        sent = await gmail.users.messages.send({ userId: "me", requestBody: { raw } });
      } catch (error) {
        const code = String(error?.code || error?.response?.status || "gmail_api_error").slice(0, 80);
        await deliveryRef.update({ status: "failed", errorCode: code, failedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }).catch((logError) => {
          console.error("Não foi possível registrar a falha do e-mail:", logError?.code || "erro Firestore");
        });
        results.push({ uid: recipientUid, nome: professor.nome, email: professor.email, status: "failed", message: "O Gmail API recusou este envio." });
        continue;
      }
      try {
        await deliveryRef.update({ status: "sent", gmailMessageId: sent.data.id || null, sentAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
        results.push({ uid: recipientUid, nome: professor.nome, email: professor.email, status: "sent", message: "Enviado." });
      } catch (error) {
        console.error("E-mail enviado, mas histórico não foi atualizado:", error?.code || "erro Firestore");
        results.push({ uid: recipientUid, nome: professor.nome, email: professor.email, status: "sent", message: "Enviado; não foi possível atualizar o histórico." });
      }
    }

    return { results };
  }
);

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
  }
);
