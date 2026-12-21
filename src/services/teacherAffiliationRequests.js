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

function removerVinculoInativo(unidadesInativas, turmasInativas, unidade, turma, turmasPorUnidade) {
  const unidadesAtivas = normalizarLista(unidadesInativas)
    .filter((item) => normalizarUnidade(item) !== normalizarUnidade(unidade));
  const turmasAtivas = [];
  (Array.isArray(turmasInativas) ? turmasInativas : []).forEach((item) => {
    if (typeof item !== "string") {
      turmasAtivas.push(item);
      return;
    }
    if (item.includes("::")) {
      const [unidadeItem, ...resto] = item.split("::");
      if (normalizarUnidade(unidadeItem) !== normalizarUnidade(unidade)
        || normalizarTurma(resto.join("::")) !== normalizarTurma(turma)) {
        turmasAtivas.push(item);
      }
      return;
    }
    if (normalizarTurma(item) !== normalizarTurma(turma)) {
      turmasAtivas.push(item);
      return;
    }
    Object.entries(turmasPorUnidade || {}).forEach(([unidadeItem, turmas]) => {
      if (normalizarUnidade(unidadeItem) !== normalizarUnidade(unidade)
        && turmas.some((nome) => normalizarTurma(nome) === normalizarTurma(turma))) {
        turmasAtivas.push(`${unidadeItem}::${item}`);
      }
    });
  });
  return { unidadesInativas: unidadesAtivas, turmasInativas: [...new Set(turmasAtivas)] };
}

function dataLocalAtual() {
  const data = new Date();
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, "0")}-${String(data.getDate()).padStart(2, "0")}`;
}

function adicionarVinculoTurmaMateria(vinculos, turma, unidade, vinculadoEm) {
  const materiaKey = String(turma?.materiaKey || turma?.key || "");
  const turmaNome = String(turma?.nome || "");
  if (!materiaKey || !turmaNome) return;
  const existente = vinculos.some((vinculo) =>
    normalizarUnidade(vinculo?.unidade) === normalizarUnidade(unidade)
    && normalizarTurma(vinculo?.turma) === normalizarTurma(turmaNome)
    && String(vinculo?.materiaKey || "") === materiaKey
  );
  if (!existente) {
    vinculos.push({
      unidade,
      turma: turmaNome,
      serie: turma.serie || "",
      materiaKey,
      materiaNome: turma.materiaNome || turma.nomeMateria || turma.nomeDisciplina || turma.materia?.nome || turma.nome,
      vinculadoEm,
    });
  }
}

export function chaveItemSolicitacao(item) {
  if (item.tipo === "turma") {
    if (item.materiaKey) {
      return JSON.stringify([
        "turma_materia",
        String(item.id || ""),
        normalizarUnidade(item.unidade),
        normalizarTurma(item.nome),
        normalizarTurma(item.serie),
        String(item.materiaKey),
      ]);
    }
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
      if (!nome) return;
      const materias = Array.isArray(turma?.disciplinas) ? turma.disciplinas : [];
      const itemBase = {
        tipo: "turma",
        id: typeof turma === "object" ? turma.id || "" : "",
        unidade: grupo.unidade || "",
        nome,
        serie: typeof turma === "object" ? turma.serie || "" : "",
      };
      if (materias.length) {
        materias.forEach((materia) => {
          const materiaKey = String(typeof materia === "string" ? materia : materia?.key || "");
          if (materiaKey) itens.push({
            ...itemBase,
            materiaKey,
            materiaNome: typeof materia === "string" ? materia : materia?.nome || materiaKey,
          });
        });
      } else {
        itens.push(itemBase);
      }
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
    let unidadesInativas = normalizarLista(professor.unidadesInativas);
    let turmasInativas = Array.isArray(professor.turmasInativas) ? [...professor.turmasInativas] : [];
    const disciplinasVinculadasEm = { ...(professor.disciplinasVinculadasEm || {}) };
    const vinculosTurmaMateria = Array.isArray(professor.vinculosTurmaMateria)
      ? [...professor.vinculosTurmaMateria]
      : [];
    const dataVinculo = dataLocalAtual();
    const turmasSolicitadas = Array.isArray(solicitacao.turmasSolicitadas)
      ? solicitacao.turmasSolicitadas
      : [];

    turmasSolicitadas.forEach((grupo) => {
      if (!grupo || typeof grupo.unidade !== "string" || !Array.isArray(grupo.turmas)) return;
      adicionarUnico(unidades, grupo.unidade);
      if (!turmasPorUnidade[grupo.unidade]) turmasPorUnidade[grupo.unidade] = [];
      grupo.turmas.forEach((turma) => {
        if (!turma || typeof turma.nome !== "string") return;
        const ativos = removerVinculoInativo(unidadesInativas, turmasInativas, grupo.unidade, turma.nome, turmasPorUnidade);
        unidadesInativas = ativos.unidadesInativas;
        turmasInativas = ativos.turmasInativas;
        (Array.isArray(turma.disciplinas) ? turma.disciplinas : []).forEach((materia) => {
          adicionarVinculoTurmaMateria(vinculosTurmaMateria, {
            ...turma,
            materiaKey: typeof materia === "string" ? materia : materia?.key,
            materiaNome: typeof materia === "string" ? materia : materia?.nome,
          }, grupo.unidade, dataVinculo);
        });
        if (!turmasPorUnidade[grupo.unidade].some((atual) => normalizarTurma(atual) === normalizarTurma(turma.nome))) {
          turmasPorUnidade[grupo.unidade].push(turma.nome);
        }
        if (typeof turma.serie === "string") adicionarUnico(series, turma.serie);
      });
    });

    (Array.isArray(solicitacao.disciplinasSolicitadas) ? solicitacao.disciplinasSolicitadas : [])
      .forEach((disciplina) => {
        const key = typeof disciplina === "string" ? disciplina : disciplina?.key;
        if (typeof key === "string") {
          if (!disciplinas.includes(key)) disciplinasVinculadasEm[key] = dataVinculo;
          adicionarUnico(disciplinas, key, (item) => item);
        }
      });

    const dadosAtualizados = { disciplinas, disciplinasVinculadasEm };
    if (turmasSolicitadas.length) {
      dadosAtualizados.unidadesInativas = unidadesInativas;
      dadosAtualizados.turmasInativas = turmasInativas;
    }
    if (vinculosTurmaMateria.length) dadosAtualizados.vinculosTurmaMateria = vinculosTurmaMateria;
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
      const disciplinasVinculadasEm = { ...(professor.disciplinasVinculadasEm || {}) };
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
        const ativos = removerVinculoInativo(
          professor.unidadesInativas,
          professor.turmasInativas,
          unidade,
          itemSolicitado.nome,
          turmasPorUnidade
        );
        dadosProfessorAtualizados = {
          unidade: unidades.join(","),
          turmas: Object.entries(turmasPorUnidade)
            .filter(([, lista]) => lista.length)
            .map(([nomeUnidade, lista]) => `${nomeUnidade}: ${lista.join(", ")}`)
            .join(" | "),
          series: series.join(","),
          unidadesInativas: ativos.unidadesInativas,
          turmasInativas: ativos.turmasInativas,
        };
        if (itemSolicitado.materiaKey) {
          if (!disciplinas.includes(itemSolicitado.materiaKey)) {
            throw new Error("A matéria selecionada não está mais vinculada ao professor.");
          }
          const vinculosTurmaMateria = Array.isArray(professor.vinculosTurmaMateria)
            ? [...professor.vinculosTurmaMateria]
            : [];
          adicionarVinculoTurmaMateria(vinculosTurmaMateria, {
            ...itemSolicitado,
            materiaKey: itemSolicitado.materiaKey,
            materiaNome: itemSolicitado.materiaNome,
          }, unidade, dataLocalAtual());
          dadosProfessorAtualizados.vinculosTurmaMateria = vinculosTurmaMateria;
        }
      } else {
        if (!disciplinas.includes(itemSolicitado.key)) {
          disciplinasVinculadasEm[itemSolicitado.key] = dataLocalAtual();
        }
        adicionarUnico(disciplinas, itemSolicitado.key, (valor) => valor);
        dadosProfessorAtualizados = { disciplinas, disciplinasVinculadasEm };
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
      materiaKey: itemSolicitado.materiaKey || "",
      materiaNome: itemSolicitado.materiaNome || "",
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
      ? `${itemSolicitado.nome}${itemSolicitado.unidade ? ` · ${itemSolicitado.unidade}` : ""}${itemSolicitado.materiaNome ? ` · ${itemSolicitado.materiaNome}` : ""}`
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
