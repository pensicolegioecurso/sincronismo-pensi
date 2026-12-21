import {
  addDoc,
  collection,
  doc,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "./firebase";
import { normalizarTurma, normalizarUnidade, parseTurmasPorUnidade } from "../utils/turmas";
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

export function chaveItemSolicitacao(item) {
  if (item.tipo === "turma") {
    return JSON.stringify([
      "turma",
      String(item.id || ""),
      normalizarUnidade(item.unidade),
      normalizarTurma(item.nome),
      normalizarTurma(item.serie),
    ]);
  }
  return JSON.stringify(["materia", String(item.key || "")]);
}

export function obterItensSolicitacao(solicitacao) {
  const itens = [];
  (Array.isArray(solicitacao.turmasSolicitadas) ? solicitacao.turmasSolicitadas : []).forEach((grupo) => {
    (Array.isArray(grupo?.turmas) ? grupo.turmas : []).forEach((turma) => {
      const nome = typeof turma === "string" ? turma : turma?.nome || turma?.turma || "";
      if (nome) itens.push({
        tipo: "turma",
        id: typeof turma === "object" ? turma.id || "" : "",
        unidade: grupo.unidade || "",
        nome,
        serie: typeof turma === "object" ? turma.serie || "" : "",
      });
    });
  });
  (Array.isArray(solicitacao.disciplinasSolicitadas) ? solicitacao.disciplinasSolicitadas : []).forEach((materia) => {
    const key = typeof materia === "string" ? materia : materia?.key || materia?.nome || "";
    const nome = typeof materia === "string" ? materia : materia?.nome || materia?.key || "";
    if (key) itens.push({ tipo: "materia", key, nome });
  });

  const unicos = new Map();
  itens.forEach((item) => unicos.set(chaveItemSolicitacao(item), item));
  return [...unicos.values()];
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

export async function revisarItemSolicitacaoVinculo(solicitacaoId, reviewerUid, item, aprovar, reviewerName = "Equipe Pensi") {
  const solicitacaoRef = doc(db, "solicitacoes_vinculo_professor", solicitacaoId);
  const itemId = chaveItemSolicitacao(item);

  await runTransaction(db, async (transaction) => {
    const solicitacaoSnap = await transaction.get(solicitacaoRef);
    if (!solicitacaoSnap.exists()) throw new Error("Esta solicitação não existe mais.");
    const solicitacao = solicitacaoSnap.data();
    if (solicitacao.status !== "pending") throw new Error("Esta solicitação já foi analisada.");
    if (solicitacao.professorUid === reviewerUid) {
      throw new Error("Você não pode analisar uma solicitação feita por você.");
    }

    const itens = obterItensSolicitacao(solicitacao);
    const itemSolicitado = itens.find((atual) => chaveItemSolicitacao(atual) === itemId);
    if (!itemSolicitado) throw new Error("Este pedido não faz mais parte da solicitação.");

    const revisoesAnteriores = Array.isArray(solicitacao.itensRevisados) ? solicitacao.itensRevisados : [];
    if (revisoesAnteriores.some((revisao) => revisao.itemId === itemId)) {
      throw new Error("Este pedido já foi analisado.");
    }

    let dadosProfessorAtualizados = null;
    if (aprovar) {
      const professorRef = doc(db, "users", solicitacao.professorUid);
      const professorSnap = await transaction.get(professorRef);
      if (!professorSnap.exists()) throw new Error("O cadastro deste professor não existe mais.");

      const professor = professorSnap.data();
      const unidades = normalizarLista(professor.unidade);
      const turmasPorUnidade = parseTurmasPorUnidade(professor.turmas || "");
      const series = normalizarLista(professor.series);
      const disciplinas = normalizarLista(professor.disciplinas);
      if (itemSolicitado.tipo === "turma") {
        adicionarUnico(unidades, itemSolicitado.unidade, normalizarUnidade);
        const unidadeExistente = Object.keys(turmasPorUnidade)
          .find((unidade) => normalizarUnidade(unidade) === normalizarUnidade(itemSolicitado.unidade));
        const unidade = unidadeExistente || itemSolicitado.unidade;
        if (!turmasPorUnidade[unidade]) turmasPorUnidade[unidade] = [];
        if (!turmasPorUnidade[unidade].some((atual) => normalizarTurma(atual) === normalizarTurma(itemSolicitado.nome))) {
          turmasPorUnidade[unidade].push(itemSolicitado.nome);
        }
        adicionarUnico(series, itemSolicitado.serie, normalizarTurma);
        dadosProfessorAtualizados = {
          unidade: unidades.join(","),
          turmas: Object.entries(turmasPorUnidade)
            .filter(([, lista]) => lista.length)
            .map(([nomeUnidade, lista]) => `${nomeUnidade}: ${lista.join(", ")}`)
            .join(" | "),
          series: series.join(","),
        };
      } else {
        adicionarUnico(disciplinas, itemSolicitado.key, (valor) => valor);
        dadosProfessorAtualizados = { disciplinas };
      }

      const feedActivities = Array.isArray(professor.feedActivities) ? professor.feedActivities : [];
      const feedActivityId = `affiliation:${solicitacaoId}:${itemId}`;
      dadosProfessorAtualizados.feedActivities = [
        ...feedActivities.filter((activity) => activity?.id !== feedActivityId),
        {
          id: feedActivityId,
          type: "affiliation_approved",
          actorName: reviewerName,
          message: "Sua solicitação de vínculo foi aprovada.",
          createdAt: new Date().toISOString(),
        },
      ].slice(-100);
      transaction.update(professorRef, dadosProfessorAtualizados);
    }

    const revisao = {
      itemId,
      tipo: itemSolicitado.tipo,
      unidade: itemSolicitado.unidade || "",
      nome: itemSolicitado.nome,
      serie: itemSolicitado.serie || "",
      key: itemSolicitado.key || "",
      status: aprovar ? "approved" : "rejected",
      reviewedBy: reviewerUid,
      reviewedAt: new Date().toISOString(),
    };
    const itensRevisados = [...revisoesAnteriores, revisao];
    const itensAprovadosIds = Array.isArray(solicitacao.itensAprovadosIds) ? solicitacao.itensAprovadosIds : [];
    const itensRejeitadosIds = Array.isArray(solicitacao.itensRejeitadosIds) ? solicitacao.itensRejeitadosIds : [];
    const idsDaDecisao = aprovar ? itensAprovadosIds : itensRejeitadosIds;
    if (!idsDaDecisao.includes(itemId)) idsDaDecisao.push(itemId);
    const statusPorItem = new Map(itensRevisados.map((itemRevisado) => [itemRevisado.itemId, itemRevisado.status]));
    const todosRevisados = itens.every((itemAtual) => statusPorItem.has(chaveItemSolicitacao(itemAtual)));
    const statusItens = itens.map((itemAtual) => statusPorItem.get(chaveItemSolicitacao(itemAtual)));
    const statusSolicitacao = !todosRevisados
      ? "pending"
      : statusItens.every((status) => status === "approved")
        ? "approved"
        : statusItens.every((status) => status === "rejected")
          ? "rejected"
          : "partially_approved";

    transaction.update(solicitacaoRef, {
      itensRevisados,
      itensAprovadosIds,
      itensRejeitadosIds,
      status: statusSolicitacao,
      reviewedBy: reviewerUid,
      reviewedAt: serverTimestamp(),
    });

    const tipoAlvo = itemSolicitado.tipo === "turma" ? "turma" : "matéria";
    const alvo = itemSolicitado.tipo === "turma"
      ? `${itemSolicitado.nome}${itemSolicitado.unidade ? ` · ${itemSolicitado.unidade}` : ""}`
      : itemSolicitado.nome;
    const decisao = aprovar ? "aprovada" : "recusada";
    const notificacao = criarNotificacao(solicitacao.professorUid, {
      type: aprovar ? "affiliation_approved" : "affiliation_rejected",
      title: `Solicitação de ${tipoAlvo} ${decisao}`,
      message: `Sua solicitação para ${alvo} foi ${decisao}.`,
      actorUid: reviewerUid,
      actorName: reviewerName,
      sourceId: solicitacaoId,
      sourceItemId: itemId,
    });
    if (notificacao) transaction.set(notificacao.ref, notificacao.data);
  });
}
