import { normalizarTurma, normalizarUnidade } from "./turmas.js";
import { obterAnoLetivoAtual, obterValorPorAno } from "./anoLetivo";

function dataIso(valor) {
  if (typeof valor === "string") return valor.match(/^\d{4}-\d{2}-\d{2}/)?.[0] || "";
  if (valor instanceof Date && !Number.isNaN(valor.getTime())) {
    const ano = valor.getFullYear();
    const mes = String(valor.getMonth() + 1).padStart(2, "0");
    const dia = String(valor.getDate()).padStart(2, "0");
    return `${ano}-${mes}-${dia}`;
  }
  if (typeof valor?.toDate === "function") return dataIso(valor.toDate());
  return "";
}

export function obterAcessoMateriaNaTurma(user, materiaKey, unidade, turma, anoLetivo = obterAnoLetivoAtual()) {
  const turmaNormalizada = normalizarTurma(turma);
  const unidadeNormalizada = normalizarUnidade(unidade);
  const disciplinasDoAno = obterValorPorAno(user?.disciplinasPorAno, anoLetivo, user?.disciplinas || []);
  const disciplinasDoUsuario = Array.isArray(disciplinasDoAno)
    ? disciplinasDoAno
    : String(disciplinasDoAno || "").split(",");
  const possuiMateriasVinculadas = disciplinasDoUsuario.some((item) => String(item || "").trim());
  const possuiMateria = disciplinasDoUsuario.some((item) => String(item || "").trim() === String(materiaKey || "").trim());
  if (possuiMateriasVinculadas && !possuiMateria) return { permitido: false, inicio: "" };

  const vinculosDoAno = obterValorPorAno(
    user?.vinculosTurmaMateriaPorAno,
    anoLetivo,
    user?.vinculosTurmaMateria || []
  );
  const vinculos = Array.isArray(vinculosDoAno) ? vinculosDoAno : [];
  const vinculosDaTurma = vinculos.filter((vinculo) =>
    normalizarTurma(vinculo?.turma) === turmaNormalizada
    && (!unidadeNormalizada || normalizarUnidade(vinculo?.unidade) === unidadeNormalizada)
  );
  const vinculosDaMateria = vinculosDaTurma.filter((vinculo) => String(vinculo?.materiaKey || "") === String(materiaKey || ""));
  const vinculosEmDoAno = obterValorPorAno(
    user?.disciplinasVinculadasEmPorAno,
    anoLetivo,
    user?.disciplinasVinculadasEm || {}
  );
  const inicioMateria = dataIso(vinculosEmDoAno?.[materiaKey]);

  if (vinculosDaTurma.length && !vinculosDaMateria.length && !inicioMateria) {
    return { permitido: false, inicio: "" };
  }

  const datasInicio = [
    inicioMateria,
    ...vinculosDaMateria.map((vinculo) => vinculo.vinculadoEm),
  ].map(dataIso).filter(Boolean);

  return {
    permitido: true,
    inicio: datasInicio.sort().pop() || "",
  };
}

export function obterInicioVinculoTurma(user, unidade, turma, anoLetivo = obterAnoLetivoAtual()) {
  const turmaNormalizada = normalizarTurma(turma);
  const unidadeNormalizada = normalizarUnidade(unidade);
  const vinculosDoAno = obterValorPorAno(
    user?.vinculosTurmaMateriaPorAno,
    anoLetivo,
    user?.vinculosTurmaMateria || []
  );
  const vinculos = Array.isArray(vinculosDoAno) ? vinculosDoAno : [];
  const vinculosDaTurma = vinculos.filter((vinculo) =>
    normalizarTurma(vinculo?.turma) === turmaNormalizada
    && normalizarUnidade(vinculo?.unidade) === unidadeNormalizada
  );
  const disciplinasVinculadasEm = obterValorPorAno(
    user?.disciplinasVinculadasEmPorAno,
    anoLetivo,
    user?.disciplinasVinculadasEm || {}
  );

  if (vinculosDaTurma.length) {
    const datasInicio = vinculosDaTurma.map((vinculo) => {
      const inicioMateria = dataIso(disciplinasVinculadasEm[vinculo.materiaKey]);
      const inicioTurma = dataIso(vinculo.vinculadoEm);
      return [inicioMateria, inicioTurma].filter(Boolean).sort().pop() || "";
    });
    if (!datasInicio.every(Boolean)) return "";
    const disciplinasDoAno = obterValorPorAno(
      user?.disciplinasPorAno,
      anoLetivo,
      user?.disciplinas || []
    );
    const disciplinasDoUsuario = Array.isArray(disciplinasDoAno)
      ? disciplinasDoAno
      : String(disciplinasDoAno || "").split(",");
    const iniciosGlobais = disciplinasDoUsuario
      .map((materiaKey) => dataIso(disciplinasVinculadasEm[String(materiaKey).trim()]))
      .filter(Boolean);
    return [...datasInicio, ...iniciosGlobais].sort()[0] || "";
  }

  const disciplinasDoAno = obterValorPorAno(
    user?.disciplinasPorAno,
    anoLetivo,
    user?.disciplinas || []
  );
  const disciplinas = Array.isArray(disciplinasDoAno)
    ? disciplinasDoAno
    : String(disciplinasDoAno || "").split(",");
  const datasDisciplinas = disciplinas
    .map((materiaKey) => dataIso(disciplinasVinculadasEm[String(materiaKey).trim()]))
    .filter(Boolean);

  return datasDisciplinas.length === disciplinas.filter(Boolean).length
    ? datasDisciplinas.sort()[0] || ""
    : "";
}

export function professorPodeLecionarMateriaNaTurma(user, materiaKey, unidade, turma) {
  return obterAcessoMateriaNaTurma(user, materiaKey, unidade, turma).permitido;
}
