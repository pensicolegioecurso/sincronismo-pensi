
function normalizarTexto(valor) {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Normaliza nomes de turmas para comparação.
 *
 * Exemplos:
 * "6º anoA - M" -> "6 ano a m"
 * "6 ano a m"   -> "6 ano a m"
 * "7º ano B - T" -> "7 ano b t"
 */
export function normalizarTurma(turma) {
  return normalizarTexto(turma)
    .replace(/a[ºª°]/g, " ")
    .replace(/[ºª°.,_-]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\b(ano|serie)\s*([a-z])\b/g, "$1 $2")
    .replace(/(\d+\s*(?:ano|serie|em|efaf)(?:\s+.*?))([ab])\s+([mt])$/, "$1 $2 $3")
    .trim();
}

/**
 * Normaliza nomes de unidades.
 */
export function normalizarUnidade(unidade) {
  return normalizarTexto(unidade);
}

export function normalizarUnidadeParaBusca(unidade) {
  return normalizarUnidade(unidade).replace(/[^a-z0-9]/g, "");
}

/**
 * Converte:
 * "Copacabana: 7º anoA - M, 6º anoB - M"
 * "Campos dos Goytacazes: 6 ano a m"
 *
 * em:
 * {
 *   "Copacabana": ["7º anoA - M", "6º anoB - M"],
 *   "Campos dos Goytacazes": ["6 ano a m"]
 * }
 */
export function parseTurmasPorUnidade(turmasStr) {
  if (!turmasStr) return {};

  let blocos;
  if (Array.isArray(turmasStr)) {
    blocos = turmasStr.flatMap((item) => {
      if (typeof item === "string") return [item];
      if (!item || typeof item !== "object") return [];
      const unidade = item.unidade || item.unidadeNome || item.nomeUnidade;
      const turmas = item.turmas ?? item.turma ?? item.nome;
      if (!unidade || !turmas) return [];
      return [`${unidade}: ${Array.isArray(turmas) ? turmas.join(", ") : turmas}`];
    });
  } else if (typeof turmasStr === "object") {
    blocos = Object.entries(turmasStr).flatMap(([unidade, valor]) => {
      const turmas = valor && typeof valor === "object" && !Array.isArray(valor)
        ? valor.turmas ?? valor.turma ?? valor.nomes
        : valor;
      if (!unidade || !turmas) return [];
      return [`${unidade}: ${Array.isArray(turmas) ? turmas.join(", ") : turmas}`];
    });
  } else {
    const texto = String(turmasStr).trim();
    if (texto.startsWith("{") || texto.startsWith("[")) {
      try {
        return parseTurmasPorUnidade(JSON.parse(texto));
      } catch {
        // Mantém compatibilidade com os formatos textuais antigos.
      }
    }
    blocos = texto.split(/[|\n]+/);
  }

  const mapa = {};

  blocos
    .map((bloco) => String(bloco || "").trim())
    .filter(Boolean)
    .forEach((bloco) => {
      const idx = bloco.indexOf(":");

      if (idx === -1) return;

      const unidade = bloco.slice(0, idx).trim();
      const turmasRaw = bloco.slice(idx + 1).trim();

      if (!unidade || !turmasRaw) return;

      const turmas = turmasRaw
        .split(",")
        .map((turma) => turma.trim())
        .filter(Boolean);

      if (!mapa[unidade]) {
        mapa[unidade] = [];
      }

      turmas.forEach((turma) => {
        const existe = mapa[unidade].some(
          (item) =>
            normalizarTurma(item) === normalizarTurma(turma)
        );

        if (!existe) {
          mapa[unidade].push(turma);
        }
      });
    });

  return mapa;
}

/**
 * Chave original da turma.
 * Mantida para não alterar o formato já utilizado no restante do sistema.
 */
export function chaveTurma(unidade, turma) {
  return `${unidade}::${turma}`;
}

/**
 * Chave normalizada para comparar registros existentes
 * sem depender de acentos, espaços ou pontuação.
 */
export function chaveTurmaNormalizada(unidade, turma) {
  return `${normalizarUnidade(unidade)}::${normalizarTurma(turma)}`;
}

/**
 * Identifica a série de qualquer turma cadastrada.
 *
 * Exemplos:
 * "6 ano a m" -> "6 ano"
 * "6º anoA - M" -> "6 ano"
 * "7º ano B - T" -> "7 ano"
 * "1ª série A" -> "1 serie"
 */
export function extrairSerieTurma(turma) {
  const texto = normalizarTexto(turma);

  const ordinalNormalizado = texto.replace(/a[ºª°]/g, " ").replace(/[ºª°]/g, " ");
  const serieNormalizada = ordinalNormalizado.match(/(\d+)\s*(ano|serie|efaf|em)/);
  if (serieNormalizada) return `${serieNormalizada[1]} ${serieNormalizada[2]}`;

  const match = texto.match(
    /(\d+)\s*º?\s*(ano|serie|efaf|em)/
  );

  if (match) {
    return `${match[1]} ${match[2]}`;
  }

  const ordinal = texto.match(
    /(primeiro|segundo|terceiro|quarto|quinto|sexto|setimo|oitavo|nono)\s*(ano|serie)/
  );

  if (ordinal) {
    const numeros = {
      primeiro: "1",
      segundo: "2",
      terceiro: "3",
      quarto: "4",
      quinto: "5",
      sexto: "6",
      setimo: "7",
      oitavo: "8",
      nono: "9",
    };

    return `${numeros[ordinal[1]]} ${ordinal[2]}`;
  }

  return null;
}

/** Associa um segmento do sincronismo ao nome de uma turma cadastrada. */
export function segmentoCorrespondeATurma(segmento, turma) {
  const segmentoNormalizado = normalizarTurma(segmento);
  const turmaNormalizada = normalizarTurma(turma);
  if (!segmentoNormalizado || !turmaNormalizada) return false;
  if (segmentoNormalizado === turmaNormalizada) return true;

  const serieSegmento = extrairSerieTurma(segmento);
  const serieTurma = extrairSerieTurma(turma);
  if (serieSegmento && serieTurma && normalizarTurma(serieSegmento) === normalizarTurma(serieTurma)) {
    const qualificadoresSegmento = segmentoNormalizado.replace(normalizarTurma(serieSegmento), "").trim();
    const qualificadoresTurma = turmaNormalizada.replace(normalizarTurma(serieTurma), "")
      .replace(/\s+[a-z]\s+(?=[mt]$)/, " ").replace(/^\s*[a-z](?:\s+|$)/, "")
      .replace(/\s*[mt]$/, "").replace(/\s+/g, " ").trim();
    return qualificadoresSegmento === qualificadoresTurma;
  }

  const turmaSemDivisao = turmaNormalizada
    .replace(/\s+[a-z]\s+[mt]$/, "")
    .replace(/\s+[a-z]$/, "")
    .trim();
  return turmaSemDivisao === segmentoNormalizado;
}

/** Mapeia uma aba genérica de série/Ensino Médio para turmas mais específicas. */
export function segmentoAbrangeTurma(segmento, turma) {
  if (segmentoCorrespondeATurma(segmento, turma)) return true;

  const segmentoNormalizado = normalizarTurma(segmento);
  const serieSegmento = extrairSerieTurma(segmento);
  const serieTurma = extrairSerieTurma(turma);
  const qualificacaoSegmento = serieSegmento
    ? segmentoNormalizado.replace(normalizarTurma(serieSegmento), "").trim()
    : "";
  const qualificacaoTurma = serieTurma
    ? normalizarTurma(turma)
      .replace(normalizarTurma(serieTurma), "")
      .replace(/\s+[a-z]\s+(?=[mt]$)/, " ")
      .replace(/^\s*[a-z](?:\s+|$)/, "")
      .replace(/\s*[mt]$/, "")
      .replace(/\s+/g, " ")
      .trim()
    : "";

  if (
    serieSegmento &&
    serieTurma &&
    segmentoNormalizado === normalizarTurma(serieSegmento) &&
    normalizarTurma(serieSegmento) === normalizarTurma(serieTurma)
  ) return true;

  if (
    serieSegmento &&
    serieTurma &&
    normalizarTurma(serieSegmento) === normalizarTurma(serieTurma) &&
    normalizarTurma(serieSegmento).endsWith(" serie") &&
    ["em", "ensino medio"].includes(qualificacaoSegmento) &&
    !qualificacaoTurma
  ) return true;

  if (!segmentoNormalizado.startsWith("em")) return false;
  const qualificacao = segmentoNormalizado.slice(2).trim();
  const turmaNormalizada = normalizarTurma(turma);
  if (!qualificacao) return Boolean(serieTurma && normalizarTurma(serieTurma).includes("serie"));
  return turmaNormalizada.includes(qualificacao);
}
