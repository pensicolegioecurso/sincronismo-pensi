import {
  addDoc,
  collection,
  doc,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "./firebase";
import { normalizarTurma, parseTurmasPorUnidade } from "../utils/turmas";
import { criarNotificacao } from "./activityNotifications";

function normalizarLista(valor) {
  if (Array.isArray(valor)) return valor.map((item) => String(item).trim()).filter(Boolean);
  if (typeof valor === "string") return valor.split(",").map((item) => item.trim()).filter(Boolean);
  return [];
}

function adicionarUnico(lista, valor, normalizar = (item) => item.toLocaleLowerCase("pt-BR")) {
  const valorLimpo = String(valor || "").trim();
  if (valorLimpo && !lista.some((item) => normalizar(item) === normalizar(valorLimpo))) {
    lista.push(valorLimpo);
  }
}

export async function criarSolicitacaoVinculo({
  professor,
  turmasSolicitadas,
  disciplinasSolicitadas,
}) {
  return addDoc(collection(db, "solicitacoes_vinculo_professor"), {
    professorUid: professor.uid,
    professorNome: professor.nome || "",
    professorEmail: professor.email || "",
    turmasSolicitadas,
    disciplinasSolicitadas,
    status: "pending",
    createdAt: serverTimestamp(),
  });
}

export async function revisarSolicitacaoVinculo(solicitacaoId, reviewerUid, aprovar, reviewerName = "Equipe Pensi") {
  const solicitacaoRef = doc(db, "solicitacoes_vinculo_professor", solicitacaoId);

  if (!aprovar) {
    await runTransaction(db, async (transaction) => {
      const solicitacaoSnap = await transaction.get(solicitacaoRef);
      if (!solicitacaoSnap.exists()) throw new Error("Esta solicitação não existe mais.");
      const solicitacao = solicitacaoSnap.data();
      if (solicitacao.status !== "pending") throw new Error("Esta solicitação já foi analisada.");
      if (solicitacao.professorUid === reviewerUid) {
        throw new Error("Você não pode analisar uma solicitação feita por você.");
      }
      transaction.update(solicitacaoRef, {
        status: "rejected",
        reviewedBy: reviewerUid,
        reviewedAt: serverTimestamp(),
      });
      if (solicitacao.professorUid !== reviewerUid) {
        const notificacao = criarNotificacao(solicitacao.professorUid, {
          type: "affiliation_rejected",
          title: "Solicitação recusada",
          message: "Sua solicitação de vínculo foi recusada.",
          actorUid: reviewerUid,
          actorName: reviewerName,
          sourceId: solicitacaoId,
        });
        if (notificacao) transaction.set(notificacao.ref, notificacao.data);
      }
    });
    return;
  }

  await runTransaction(db, async (transaction) => {
    const solicitacaoSnap = await transaction.get(solicitacaoRef);
    if (!solicitacaoSnap.exists()) throw new Error("Esta solicitação não existe mais.");
    const solicitacao = solicitacaoSnap.data();
    if (solicitacao.status !== "pending") throw new Error("Esta solicitação já foi analisada.");
    if (solicitacao.professorUid === reviewerUid) {
      throw new Error("Você não pode analisar uma solicitação feita por você.");
    }

    const professorRef = doc(db, "users", solicitacao.professorUid);
    const professorSnap = await transaction.get(professorRef);
    if (!professorSnap.exists()) throw new Error("O cadastro deste professor não existe mais.");
    const professor = professorSnap.data();

    const unidades = normalizarLista(professor.unidade);
    const turmasPorUnidade = parseTurmasPorUnidade(professor.turmas || "");
    const series = normalizarLista(professor.series);
    const disciplinas = normalizarLista(professor.disciplinas);
    const turmasSolicitadas = Array.isArray(solicitacao.turmasSolicitadas)
      ? solicitacao.turmasSolicitadas
      : [];

    turmasSolicitadas.forEach((grupo) => {
      if (!grupo || typeof grupo.unidade !== "string" || !Array.isArray(grupo.turmas)) return;
      adicionarUnico(unidades, grupo.unidade);
      if (!turmasPorUnidade[grupo.unidade]) turmasPorUnidade[grupo.unidade] = [];
      grupo.turmas.forEach((turma) => {
        if (!turma || typeof turma.nome !== "string") return;
        if (!turmasPorUnidade[grupo.unidade].some((atual) => normalizarTurma(atual) === normalizarTurma(turma.nome))) {
          turmasPorUnidade[grupo.unidade].push(turma.nome);
        }
        if (typeof turma.serie === "string") adicionarUnico(series, turma.serie);
      });
    });

    (Array.isArray(solicitacao.disciplinasSolicitadas) ? solicitacao.disciplinasSolicitadas : [])
      .forEach((disciplina) => {
        const key = typeof disciplina === "string" ? disciplina : disciplina?.key;
        if (typeof key === "string") adicionarUnico(disciplinas, key, (item) => item);
      });

    const dadosAtualizados = { disciplinas };
    if (turmasSolicitadas.length) {
      dadosAtualizados.unidade = unidades.join(",");
      dadosAtualizados.turmas = Object.entries(turmasPorUnidade)
        .filter(([, lista]) => lista.length)
        .map(([unidade, lista]) => `${unidade}: ${lista.join(", ")}`)
        .join(" | ");
      dadosAtualizados.series = series.join(",");
    }
    const atividadesFeed = Array.isArray(professor.feedActivities) ? professor.feedActivities : [];
    dadosAtualizados.feedActivities = [
      ...atividadesFeed.filter((atividade) => atividade?.id !== solicitacaoId),
      {
        id: solicitacaoId,
        type: "affiliation_approved",
        actorName: reviewerName,
        message: "Sua solicitação de vínculo foi aprovada.",
        createdAt: new Date().toISOString(),
      },
    ].slice(-100);

    transaction.update(professorRef, dadosAtualizados);
    transaction.update(solicitacaoRef, {
      status: "approved",
      reviewedBy: reviewerUid,
      reviewedAt: serverTimestamp(),
    });
    if (solicitacao.professorUid !== reviewerUid) {
      const notificacao = criarNotificacao(solicitacao.professorUid, {
        type: "affiliation_approved",
        title: "Solicitação aprovada",
        message: "Sua solicitação de vínculo foi aprovada.",
        actorUid: reviewerUid,
        actorName: reviewerName,
        sourceId: solicitacaoId,
      });
      if (notificacao) transaction.set(notificacao.ref, notificacao.data);
    }
  });
}
