import { normalizarTurma, normalizarUnidade } from "./turmas";

function normalizarTexto(valor) {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

export function classificarStatusCheck(check) {
  if (!check) return null;

  const tipo = normalizarTexto(check.tipo);
  const status = normalizarTexto(check.status);
  const decisao = normalizarTexto(check.decisaoJustificativa);

  if (["cancelado", "cancelada"].includes(status)) return null;
  if ((tipo === "justificativa" && decisao === "aprovada") || status === "justificado") return "justificadas";
  if (tipo !== "justificativa" && (
    ["concluido", "concluida", "realizado", "realizada", "feito", "feita", "check", "checked", "ok"].includes(status)
    || !status
  )) {
    return "concluidas";
  }
  return "pendentes";
}

function checkCorresponde(check, unidade, turma, dia, unidadeAmbigua) {
  const data = String(check.dataReal || check.data || "").slice(0, 10);
  if (data !== dia) return false;
  const possuiUnidade = Boolean(check.unidade);
  if (possuiUnidade && normalizarUnidade(check.unidade) !== normalizarUnidade(unidade)) return false;

  const nomeTurma = check.turma || check.serie;
  if (nomeTurma && normalizarTurma(nomeTurma) !== normalizarTurma(turma)) return false;

  const idNormalizado = check.id ? ` ${normalizarTurma(check.id)} ` : "";
  if (!nomeTurma && !idNormalizado.includes(` ${normalizarTurma(turma)} `)) return false;
  if (!possuiUnidade && unidadeAmbigua) {
    return idNormalizado.includes(` ${normalizarTurma(unidade)} `);
  }
  return true;
}

export function calcularResumoPorTurma({
  turmasPorUnidade,
  checks,
  dias,
  dataCadastro,
  hoje,
  limitePendencias,
  pertenceAoPeriodo,
  isDiaLetivo,
  inicioVinculoTurma,
  incluirSemDados = false,
}) {
  const total = { concluidas: 0, pendentes: 0, justificadas: 0 };
  const unidades = new Map();
  const porTurma = [];
  const slots = [];
  const checksPorDia = new Map();
  const unidadesPorTurma = new Map();

  Object.entries(turmasPorUnidade || {}).forEach(([unidade, turmas]) => {
    (turmas || []).forEach((turma) => {
      const chaveTurma = normalizarTurma(turma);
      if (!unidadesPorTurma.has(chaveTurma)) unidadesPorTurma.set(chaveTurma, new Set());
      unidadesPorTurma.get(chaveTurma).add(normalizarUnidade(unidade));
    });
  });

  (checks || []).forEach((check) => {
    const dia = String(check.dataReal || check.data || "").slice(0, 10);
    if (!dia) return;
    if (!checksPorDia.has(dia)) checksPorDia.set(dia, []);
    checksPorDia.get(dia).push(check);
  });

  Object.entries(turmasPorUnidade || {}).forEach(([unidade, turmas]) => {
    if (incluirSemDados) {
      const chaveUnidade = normalizarUnidade(unidade);
      if (!unidades.has(chaveUnidade)) {
        unidades.set(chaveUnidade, { unidade, nome: unidade, c: 0, p: 0, j: 0 });
      }
    }

    const turmasUnicas = new Map();
    (turmas || []).forEach((turma) => turmasUnicas.set(normalizarTurma(turma), turma));

    turmasUnicas.forEach((turma) => {
      const resumoTurma = { unidade, nome: turma, c: 0, p: 0, j: 0 };
      const serie = String(turma || "");
      const unidadeAmbigua = (unidadesPorTurma.get(normalizarTurma(turma))?.size || 0) > 1;
      const inicioVinculo = inicioVinculoTurma?.(unidade, turma) || "";

      (dias || []).forEach((dia) => {
        if (dia < dataCadastro || dia > hoje) return;
        if (inicioVinculo && dia < inicioVinculo) return;
        const data = new Date(`${dia}T00:00:00`);
        if (pertenceAoPeriodo && !pertenceAoPeriodo(data)) return;
        if (isDiaLetivo && !isDiaLetivo(data, turma, serie, unidade)) return;

        const registros = (checksPorDia.get(dia) || []).filter((check) =>
          checkCorresponde(check, unidade, turma, dia, unidadeAmbigua)
        );
        const checkJustificado = registros.find((check) => classificarStatusCheck(check) === "justificadas");
        const checkConcluido = registros.find((check) => classificarStatusCheck(check) === "concluidas");
        const check = checkJustificado || checkConcluido || registros.find((item) => classificarStatusCheck(item) === "pendentes") || null;
        const status = classificarStatusCheck(check) || "pendentes";
        const tipoDoCheck = normalizarTexto(check?.tipo);
        const podeContarPendencia = dia <= limitePendencias || tipoDoCheck === "justificativa";
        if (!podeContarPendencia && status === "pendentes") return;

        if (status === "concluidas") {
          resumoTurma.c += 1;
          total.concluidas += 1;
        } else if (status === "justificadas") {
          resumoTurma.j += 1;
          total.justificadas += 1;
        } else {
          resumoTurma.p += 1;
          total.pendentes += 1;
        }

        const chaveUnidade = normalizarUnidade(unidade);
        if (!unidades.has(chaveUnidade)) {
          unidades.set(chaveUnidade, { unidade, nome: unidade, c: 0, p: 0, j: 0 });
        }
        const resumoUnidade = unidades.get(chaveUnidade);
        resumoUnidade.c += status === "concluidas" ? 1 : 0;
        resumoUnidade.p += status === "pendentes" ? 1 : 0;
        resumoUnidade.j += status === "justificadas" ? 1 : 0;
        slots.push({ unidade, turma, dia, status, check });
      });

      if (incluirSemDados || resumoTurma.c + resumoTurma.p + resumoTurma.j > 0) {
        porTurma.push(resumoTurma);
      }
    });
  });

  porTurma.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const porUnidade = [...unidades.values()]
    .filter((item) => incluirSemDados || item.c + item.p + item.j > 0)
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  return { total, porTurma, porUnidade, slots };
}
