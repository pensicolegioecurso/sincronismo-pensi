import { doc, writeBatch, collection, query, where, getDocs, serverTimestamp, Timestamp, updateDoc, deleteDoc } from "firebase/firestore";
import { db } from "./firebase";
import { obterDataAtual, dataLocalString } from "../config/dataAtual";
import { emitCacheUpdated, getCachedData, saveCachedData } from "./cache/cacheService";

const CACHE_CHECKS_PROFESSOR = "checks:professor:historico-completo";

function obterUltimaAtualizacao(checks) {
  let ultima = null;
  checks.forEach((check) => {
    const valor = check?.atualizadoEm;
    const millis = valor?.toMillis?.() ?? (typeof valor === "string" ? Date.parse(valor) : valor instanceof Date ? valor.getTime() : 0);
    if (millis && (!ultima || millis > ultima)) ultima = millis;
  });
  return ultima ? new Date(ultima).toISOString() : null;
}

function limpar(s) {
  return String(s || "").trim().toLowerCase();
}

export function gerarIdCheck({ disciplina, serie, unidade = "", semanaIdx, diaNome, aulaIndex }) {
  const d = limpar(disciplina);
  const s = limpar(serie);
  const data = limpar(semanaIdx); 
  const dia = limpar(diaNome);
  const a = limpar(aulaIndex);
  const u = limpar(unidade).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  return `${d}_${s}_${u ? `${u}_` : ""}${data}_${dia}_${a}`;
}

export function normalizarCheckCache(check) {
  if (check?.id || !check?.disciplina || !check?.serie || !check?.dataReal || !check?.diaNome || check?.aulaIndex == null) return check;
  return {
    ...check,
    id: gerarIdCheck({
      disciplina: check.disciplina,
      serie: check.serie,
      unidade: check.unidade,
      semanaIdx: check.dataReal,
      diaNome: check.diaNome,
      aulaIndex: check.aulaIndex,
    }),
  };
}

export async function salvarCheck({
  uid, email, disciplina, unidade, turmasParaAplicar, semanaIdx, diaNome, aulaIndex,
  tipo, justificativa, observacao, aplicacoes,
}) {
  if (String(semanaIdx || "") > dataLocalString(obterDataAtual())) {
    throw new Error("Não é possível registrar check ou justificativa em uma data futura.");
  }

  const batch = writeBatch(db);
  const checksParaCache = [];

  const alvos = Array.isArray(aplicacoes) && aplicacoes.length
    ? aplicacoes
    : (turmasParaAplicar || []).map((turma) => ({ turma, unidade, justificativa, observacao }));
  alvos.forEach((alvo) => {
    const nomeTurma = alvo.turma;
    const id = gerarIdCheck({ disciplina, serie: nomeTurma, unidade: alvo.unidade || unidade, semanaIdx, diaNome, aulaIndex });
    const ref = doc(db, "checks", id);

    const dataHora = new Date().toISOString();
    const payload = {
      professorUid: uid,
      professorEmail: email,
      disciplina: limpar(disciplina),
      serie: limpar(nomeTurma),
      unidade: alvo.unidade || unidade || "",
      dataReal: limpar(semanaIdx),
      diaNome: limpar(diaNome),
      aulaIndex: limpar(aulaIndex),
      tipo: tipo || "aula", 
      status: tipo === "aula" ? "Concluído" : "Pendente",
      justificativa: alvo.justificativa ?? justificativa ?? "",
      ...(tipo === "justificativa" ? { decisaoJustificativa: "pendente" } : {}),
      observacao: alvo.observacao ?? observacao ?? "",
      dataHora,
      criadoEm: serverTimestamp(),
      atualizadoEm: serverTimestamp(),
    };

    batch.set(ref, payload);
    checksParaCache.push({
      id,
      ...payload,
      criadoEm: dataHora,
      atualizadoEm: dataHora,
    });
  });

  await batch.commit();
  await atualizarCacheChecks(uid, (checksDocumentos) => {
    checksParaCache.forEach((check) => checksDocumentos.set(check.id, { ...checksDocumentos.get(check.id), ...check }));
  });
  return checksParaCache;
}

export async function editarCheck(uid, check, texto) {
  if (!uid || (check?.professorUid || check?.uid) !== uid) throw new Error("Não foi possível validar a propriedade deste registro.");
  const campo = check.tipo === "justificativa" ? "justificativa" : "observacao";
  const valor = String(texto ?? "").trim();
  if (campo === "justificativa" && !valor) throw new Error("A justificativa não pode ficar vazia.");
  const atualizadoEm = new Date().toISOString();
  await updateDoc(doc(db, "checks", check.id), {
    [campo]: valor,
    atualizadoEm: serverTimestamp(),
  });
  const atualizado = { ...check, [campo]: valor, atualizadoEm };
  await atualizarCacheChecks(uid, (checksDocumentos) => checksDocumentos.set(check.id, atualizado));
  return atualizado;
}

export async function excluirCheck(uid, check) {
  if (!uid || (check?.professorUid || check?.uid) !== uid) throw new Error("Não foi possível validar a propriedade deste registro.");
  await deleteDoc(doc(db, "checks", check.id));
  await atualizarCacheChecks(uid, (checksDocumentos) => checksDocumentos.delete(check.id));
}

async function atualizarCacheChecks(uid, atualizar) {
  const cached = await getCachedData(uid, CACHE_CHECKS_PROFESSOR);
  if (!cached) return;
  const checksDocumentos = new Map((cached?.data?.checksDocumentos || [])
    .map(normalizarCheckCache)
    .filter(Boolean)
    .map((check) => [check.id, check]));
  atualizar(checksDocumentos);
  const documentos = [...checksDocumentos.values()];
  const dados = {
    checksDocumentos: documentos,
    checksSet: new Set(documentos
      .filter((check) => check.tipo !== "justificativa" || check.decisaoJustificativa === "aprovada")
      .map((check) => check.id)),
  };
  const metadata = {
    ...(cached?.metadata || {}),
    latestUpdatedAt: obterUltimaAtualizacao(documentos) || cached?.metadata?.latestUpdatedAt || null,
  };
  await saveCachedData(uid, CACHE_CHECKS_PROFESSOR, dados, metadata);
  emitCacheUpdated(uid, CACHE_CHECKS_PROFESSOR, dados, metadata);
}

export async function atualizarCheckDoCacheProfessor(uid, check) {
  if (!uid || !check?.id) return;
  await atualizarCacheChecks(uid, (checksDocumentos) => {
    checksDocumentos.set(check.id, { ...checksDocumentos.get(check.id), ...check });
  });
}

export function transformarChecksSnapshot(snap) {
  const checks = new Set();
  const documentos = [];
  snap.forEach((documento) => {
    const dados = documento.data();
    documentos.push({ id: documento.id, ...dados });
    if (dados.tipo !== "justificativa" || dados.decisaoJustificativa === "aprovada") checks.add(documento.id);
  });
  return {
    checksSet: checks,
    checksDocumentos: documentos,
    latestUpdatedAt: obterUltimaAtualizacao(documentos),
  };
}

export function criarConsultaChecksDoProfessor(uid, atualizadoDesde = null) {
  const filtros = [where("professorUid", "==", uid)];
  if (atualizadoDesde) filtros.push(where("atualizadoEm", ">=", Timestamp.fromDate(new Date(Math.max(0, Date.parse(atualizadoDesde) - 1000)))));
  return query(collection(db, "checks"), ...filtros);
}

export function criarConsultasChecksDoProfessor(uid, atualizadoDesde = null) {
  const atualizacao = atualizadoDesde ? Timestamp.fromDate(new Date(atualizadoDesde)) : null;
  const professorUid = query(
    collection(db, "checks"),
    where("professorUid", "==", uid),
    ...(atualizacao ? [where("atualizadoEm", ">=", atualizacao)] : [])
  );
  const legadoUid = query(
    collection(db, "checks"),
    where("uid", "==", uid)
  );
  return { professorUid, legadoUid };
}

export function criarConsultaJustificativasDoProfessor(uid) {
  return query(collection(db, "checks"), where("professorUid", "==", uid), where("tipo", "==", "justificativa"));
}

export async function carregarChecksDoProfessor(uid, atualizadoDesde = null) {
  const consultas = criarConsultasChecksDoProfessor(uid, atualizadoDesde);
  const [professorUidSnap, legadoUidSnap] = await Promise.all([
    getDocs(consultas.professorUid),
    getDocs(consultas.legadoUid),
  ]);
  const limite = atualizadoDesde ? Date.parse(atualizadoDesde) : null;
  const porId = new Map();
  for (const snapshot of [professorUidSnap, legadoUidSnap]) {
    snapshot.docs.forEach((documento) => {
      const dados = documento.data();
      const atualizadoEm = dados.atualizadoEm?.toMillis?.()
        ?? (typeof dados.atualizadoEm === "string" ? Date.parse(dados.atualizadoEm) : dados.atualizadoEm instanceof Date ? dados.atualizadoEm.getTime() : 0);
      if (limite && (!atualizadoEm || atualizadoEm < limite)) return;
      porId.set(documento.id, { id: documento.id, ...dados });
    });
  }
  const documentos = [...porId.values()];
  return {
    checksSet: new Set(documentos
      .filter((dados) => dados.tipo !== "justificativa" || dados.decisaoJustificativa === "aprovada")
      .map((dados) => dados.id)),
    checksDocumentos: documentos,
    latestUpdatedAt: obterUltimaAtualizacao(documentos),
  };
}
