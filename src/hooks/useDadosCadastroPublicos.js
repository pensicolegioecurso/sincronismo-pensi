import { useCallback, useRef, useState } from "react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "../services/firebase";
import { obterAnoLetivoAtual, filtrarRegistrosPorAno } from "../utils/anoLetivo";
import { normalizarUnidadeParaBusca } from "../utils/turmas";
import { obterSincronismosDoAno } from "../services/sincronismos";

const CACHE_PUBLICO_KEY = "sincronismos:cadastro-publico:v3";
const CACHE_PUBLICO_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_TURMAS_TTL_MS = 60 * 60 * 1000;

export function invalidarCacheDadosCadastroPublicos(anoLetivo) {
  try {
    const prefixo = `${CACHE_PUBLICO_KEY}:${anoLetivo}:`;
    const chaves = Object.keys(localStorage).filter((chave) => chave.startsWith(prefixo));
    chaves.forEach((chave) => localStorage.removeItem(chave));
  } catch (error) {
    console.warn("Não foi possível invalidar o cache local das opções de cadastro:", error);
  }
}

function normalizarLista(valor) {
  if (Array.isArray(valor)) return valor.map((item) => String(item).trim()).filter(Boolean);
  if (typeof valor === "string") return valor.split(",").map((item) => item.trim()).filter(Boolean);
  return [];
}

function normalizarTexto(valor) {
  return String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
}

function normalizarIdSegmento(valor) {
  return String(valor || "").replace(/__\d{4}$/, "");
}

function prepararCatalogoDoAno(documentos, anoLetivo, nomeColecao) {
  const registros = documentos.map((documento) => ({
    id: documento.id,
    ...documento.data(),
  }));
  const doAno = registros.filter((item) => String(item.anoLetivo || "").trim() === String(anoLetivo));
  const idsDoAno = new Set(doAno.map((item) => item.id));
  const anoAnterior = String(Number(anoLetivo) - 1);
  const fonte = registros.filter((item) => item.id !== "__catalog__"
    && String(item.anoLetivo || "").trim() === anoAnterior);
  const origem = fonte.length
    ? fonte
    : String(anoLetivo) === obterAnoLetivoAtual()
      ? registros.filter((item) => item.id !== "__catalog__" && !String(item.anoLetivo || "").trim())
      : [];
  const faltantes = origem.filter((item) => {
    const base = String(item.id).replace(/__\d{4}$/, "");
    return !idsDoAno.has(`${base}__${anoLetivo}`);
  }).map((item) => {
    const base = String(item.id).replace(/__\d{4}$/, "");
    const dados = { ...item, id: `${base}__${anoLetivo}`, anoLetivo: String(anoLetivo) };
    if (nomeColecao === "unidades_db" && Array.isArray(dados.segmentos)) {
      dados.segmentos = dados.segmentos.map((id) =>
        `${normalizarIdSegmento(id)}__${anoLetivo}`
      );
    }
    return dados;
  });
  return [...doAno, ...faltantes];
}

function turmaCorrespondeASerie(turma, serie) {
  return normalizarTexto(turma.serie) === normalizarTexto(serie);
}

function sincronismoDisponivelNaUnidade(sincronismo, unidade) {
  const unidades = normalizarLista(sincronismo.unidades);
  const todasUnidades = sincronismo.todasUnidades === true
    || (sincronismo.todasUnidades !== false && unidades.length === 0);
  if (todasUnidades) {
    return !normalizarLista(sincronismo.unidadesExcluidas).some((item) =>
      normalizarUnidadeParaBusca(item) === normalizarUnidadeParaBusca(unidade)
    );
  }
  return unidades.some((item) =>
    normalizarUnidadeParaBusca(item) === normalizarUnidadeParaBusca(unidade)
  );
}

function lerCachePublico(chave, ttlMs = CACHE_PUBLICO_TTL_MS) {
  try {
    const record = JSON.parse(localStorage.getItem(chave) || "null");
    if (!record || Date.now() - Number(record.salvoEm || 0) >= ttlMs) return null;
    return record.dados;
  } catch {
    return null;
  }
}

function salvarCachePublico(chave, dados) {
  try {
    localStorage.setItem(chave, JSON.stringify({ salvoEm: Date.now(), dados }));
  } catch {
    // Cache local opcional.
  }
}

function segmentoDisponivelNaUnidade(segmento, unidade, idsAtribuidos = []) {
  const unidadesSegmento = normalizarLista(segmento.unidades);
  const unidadesExcluidas = normalizarLista(segmento.unidadesExcluidas);
  const idsAtribuidosNormalizados = new Set(idsAtribuidos.map(normalizarIdSegmento));
  const atribuicaoLegada = idsAtribuidosNormalizados.has(normalizarIdSegmento(segmento.id));
  const todasUnidades = segmento.todasUnidades === true
    || (segmento.todasUnidades !== false && unidadesSegmento.length === 0);
  if (todasUnidades) {
    return !unidadesExcluidas.some((item) =>
      normalizarUnidadeParaBusca(item) === normalizarUnidadeParaBusca(unidade)
    )
  }
  return atribuicaoLegada || unidadesSegmento.some((item) =>
    normalizarUnidadeParaBusca(item) === normalizarUnidadeParaBusca(unidade)
  );
}

export function useDadosCadastroPublicos({
  anoLetivo = obterAnoLetivoAtual(),
  turmasDiretoDoFirestore = false,
} = {}) {
  const [unidades, setUnidades] = useState([]);
  const [segmentosPorUnidade, setSegmentosPorUnidade] = useState({});
  const [materiasSegmentosPorUnidade, setMateriasSegmentosPorUnidade] = useState({});
  const [turmasPorUnidade, setTurmasPorUnidade] = useState({});
  const [carregandoUnidades, setCarregandoUnidades] = useState(false);
  const [unidadesCarregadas, setUnidadesCarregadas] = useState(false);
  const [segmentosCarregando, setSegmentosCarregando] = useState({});
  const [materiasSegmentosCarregando, setMateriasSegmentosCarregando] = useState({});
  const [turmasCarregando, setTurmasCarregando] = useState({});
  const [erros, setErros] = useState({});
  const requisicoesRef = useRef(new Map());
  const requisicoesMateriasSegmentosRef = useRef(new Map());
  const errosSegmentosRef = useRef(new Map());

  const carregarRecurso = useCallback(async (tipo, parametros, chaveCache, carregarFirestore) => {
    const cacheKey = `${CACHE_PUBLICO_KEY}:${anoLetivo}:${chaveCache}`;
    const cache = lerCachePublico(cacheKey, tipo === "turmas" ? CACHE_TURMAS_TTL_MS : CACHE_PUBLICO_TTL_MS);
    if (cache) return cache;

    const chaveRequisicao = `${anoLetivo}:${chaveCache}`;
    const requisicaoExistente = requisicoesRef.current.get(chaveRequisicao);
    if (requisicaoExistente) return requisicaoExistente;

    const requisicao = (async () => {
      let dados;
      if (import.meta.env.DEV || (tipo === "turmas" && turmasDiretoDoFirestore)) {
        dados = await carregarFirestore();
      } else {
        try {
          const query = new URLSearchParams({
            tipo,
            anoLetivo,
            anoAtual: obterAnoLetivoAtual(),
            ...parametros,
          });
          const response = await fetch(`/api/register-options?${query.toString()}`, { cache: "default" });
          const contentType = response.headers.get("content-type") || "";
          if (!contentType.toLowerCase().includes("application/json")) {
            throw new Error("A API pública retornou uma resposta que não é JSON.");
          }
          const resposta = await response.json();
          if (!response.ok || !resposta?.success || !Array.isArray(resposta[tipo])) {
            throw new Error(resposta?.message || "Falha ao carregar opções.");
          }
          dados = resposta[tipo];
        } catch (error) {
          console.warn(`Não foi possível usar a API pública para carregar ${tipo}; usando Firestore:`, error);
          dados = await carregarFirestore();
        }
      }
      salvarCachePublico(cacheKey, dados);
      return dados;
    })();
    requisicoesRef.current.set(chaveRequisicao, requisicao);
    try {
      return await requisicao;
    } finally {
      requisicoesRef.current.delete(chaveRequisicao);
    }
  }, [anoLetivo, turmasDiretoDoFirestore]);

  const carregarUnidades = useCallback(async () => {
    if (unidadesCarregadas) return unidades;
    setCarregandoUnidades(true);
    setErros((atual) => ({ ...atual, unidades: "" }));
    try {
      const lista = await carregarRecurso("unidades", {}, "unidades", async () => {
        const snapshot = await getDocs(collection(db, "unidades_db"));
        return prepararCatalogoDoAno(snapshot.docs, anoLetivo, "unidades_db")
          .filter((item) => String(item.nome || "").trim())
          .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      });
      setUnidades(lista);
      setUnidadesCarregadas(true);
      return lista;
    } catch (error) {
      console.error("Erro ao carregar unidades públicas:", error);
      setErros((atual) => ({ ...atual, unidades: "Não foi possível carregar as unidades." }));
      return [];
    } finally {
      setCarregandoUnidades(false);
    }
  }, [anoLetivo, carregarRecurso, unidades, unidadesCarregadas]);

  const carregarSegmentos = useCallback(async (unidade) => {
    const unidadeNormalizada = normalizarUnidadeParaBusca(unidade);
    if (!unidadeNormalizada) return [];
    const chave = unidadeNormalizada;
    if (segmentosPorUnidade[chave]) return segmentosPorUnidade[chave];
    setSegmentosCarregando((atual) => ({ ...atual, [chave]: true }));
    setErros((atual) => ({ ...atual, [`segmentos:${chave}`]: "" }));
    errosSegmentosRef.current.delete(chave);
    try {
      const unidadesConhecidas = unidades.length ? unidades : await carregarUnidades();
      const unidadeDb = unidadesConhecidas.find((item) =>
        normalizarUnidadeParaBusca(item.nome) === unidadeNormalizada
      );
      const idsDaUnidade = normalizarLista(unidadeDb?.segmentos);
      const lista = await carregarRecurso("segmentos", {
        unidade,
        segmentosDaUnidade: idsDaUnidade.join(","),
      }, `segmentos:${encodeURIComponent(unidadeNormalizada)}`, async () => {
        const snapshot = await getDocs(collection(db, "segmentos_db"));
        return prepararCatalogoDoAno(snapshot.docs, anoLetivo, "segmentos_db")
          .filter((item) => item.nome);
      });
      const filtrados = lista.filter((segmento) =>
        segmentoDisponivelNaUnidade(segmento, unidade, idsDaUnidade)
      ).sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"));
      setSegmentosPorUnidade((atual) => ({ ...atual, [chave]: filtrados }));
      errosSegmentosRef.current.delete(chave);
      return filtrados;
    } catch (error) {
      console.error(`Erro ao carregar segmentos da unidade ${unidade}:`, error);
      const mensagem = "Não foi possível carregar os segmentos desta unidade.";
      errosSegmentosRef.current.set(chave, mensagem);
      setErros((atual) => ({ ...atual, [`segmentos:${chave}`]: mensagem }));
      return [];
    } finally {
      setSegmentosCarregando((atual) => ({ ...atual, [chave]: false }));
    }
  }, [anoLetivo, carregarRecurso, carregarUnidades, segmentosPorUnidade, unidades]);

  const carregarMateriasSegmentos = useCallback(async (unidade) => {
    const chave = normalizarUnidadeParaBusca(unidade);
    if (!chave) return [];
    if (Object.prototype.hasOwnProperty.call(materiasSegmentosPorUnidade, chave)) {
      return materiasSegmentosPorUnidade[chave];
    }
    const requisicaoExistente = requisicoesMateriasSegmentosRef.current.get(chave);
    if (requisicaoExistente) return requisicaoExistente;

    setMateriasSegmentosCarregando((atual) => ({ ...atual, [chave]: true }));
    setErros((atual) => ({ ...atual, [`materias:${chave}`]: "" }));
    const requisicao = (async () => {
      try {
        const [segmentos, sincronismos] = await Promise.all([
          carregarSegmentos(unidade),
          obterSincronismosDoAno(anoLetivo),
        ]);
        const erroSegmentos = errosSegmentosRef.current.get(chave);
        if (erroSegmentos) throw new Error(erroSegmentos);
        const segmentosPorNome = new Map(
          segmentos
            .filter((segmento) => segmento.nome)
            .map((segmento) => [normalizarTexto(segmento.nome), String(segmento.nome).trim()])
        );
        const materias = new Map();
        sincronismos
          .filter((sincronismo) =>
            sincronismo.ativo !== false
            && String(sincronismo.ano || "").trim() === String(anoLetivo)
            && sincronismo.materia
            && sincronismoDisponivelNaUnidade(sincronismo, unidade)
          )
          .forEach((sincronismo) => {
            const segmentosDaMateria = normalizarLista(sincronismo.segmentos)
              .map((nome) => segmentosPorNome.get(normalizarTexto(nome)))
              .filter(Boolean);
            if (!segmentosDaMateria.length) return;
            const chaveMateria = String(sincronismo.materia).trim();
            const atuais = materias.get(chaveMateria) || new Set();
            segmentosDaMateria.forEach((nome) => atuais.add(nome));
            materias.set(chaveMateria, atuais);
          });
        const resultado = [...materias.entries()]
          .map(([materia, nomes]) => ({ materia, segmentos: [...nomes] }))
          .sort((a, b) => a.materia.localeCompare(b.materia, "pt-BR"));
        setMateriasSegmentosPorUnidade((atual) => ({ ...atual, [chave]: resultado }));
        return resultado;
      } catch (error) {
        console.error(`Erro ao carregar matérias e segmentos da unidade ${unidade}:`, error);
        setErros((atual) => ({
          ...atual,
          [`materias:${chave}`]: "Não foi possível carregar as matérias desta unidade.",
        }));
        return [];
      } finally {
        setMateriasSegmentosCarregando((atual) => ({ ...atual, [chave]: false }));
      }
    })();
    requisicoesMateriasSegmentosRef.current.set(chave, requisicao);
    try {
      return await requisicao;
    } finally {
      requisicoesMateriasSegmentosRef.current.delete(chave);
    }
  }, [anoLetivo, carregarSegmentos, materiasSegmentosPorUnidade]);

  const carregarTurmas = useCallback(async (unidade, seriesSelecionadas) => {
    if (!normalizarUnidadeParaBusca(unidade)) return [];
    const chave = normalizarUnidadeParaBusca(unidade);
    if (Object.prototype.hasOwnProperty.call(turmasPorUnidade, chave)) {
      return turmasPorUnidade[chave];
    }
    setTurmasCarregando((atual) => ({ ...atual, [chave]: true }));
    setErros((atual) => ({ ...atual, [`turmas:${chave}`]: "" }));
    try {
      const lista = await carregarRecurso("turmas", {
        unidade,
      }, `turmas:${encodeURIComponent(chave)}`, async () => {
        const snapshot = await getDocs(collection(db, "turmas_escolares"));
        return filtrarRegistrosPorAno(snapshot.docs, anoLetivo, (item) => item.data())
          .map((item) => ({ id: item.id, ...item.data() }));
      });
      const filtradas = lista.filter((turma) =>
        normalizarUnidadeParaBusca(turma.unidade) === normalizarUnidadeParaBusca(unidade)
        && turma.ativo !== false
      ).map((turma) => ({ ...turma, turma: String(turma.turma || turma.nome || "").trim() }));
      setTurmasPorUnidade((atual) => ({ ...atual, [chave]: filtradas }));
      return filtradas;
    } catch (error) {
      console.error(`Erro ao carregar turmas da unidade ${unidade}:`, error);
      setErros((atual) => ({ ...atual, [`turmas:${chave}`]: "Não foi possível carregar as turmas desta unidade." }));
      return [];
    } finally {
      setTurmasCarregando((atual) => ({ ...atual, [chave]: false }));
    }
  }, [anoLetivo, carregarRecurso, turmasPorUnidade]);

  const getSegmentosPorUnidade = useCallback((unidade) =>
    segmentosPorUnidade[normalizarUnidadeParaBusca(unidade)] || [],
  [segmentosPorUnidade]);

  const getMateriasSegmentosPorUnidade = useCallback((unidade) =>
    materiasSegmentosPorUnidade[normalizarUnidadeParaBusca(unidade)] || [],
  [materiasSegmentosPorUnidade]);

  const getSegmentosPorMateriaEUnidade = useCallback((materia, unidade) =>
    getMateriasSegmentosPorUnidade(unidade)
      .find((item) => item.materia === materia)?.segmentos || [],
  [getMateriasSegmentosPorUnidade]);

  const temSegmentosCarregadosDaUnidade = useCallback((unidade) =>
    Object.prototype.hasOwnProperty.call(segmentosPorUnidade, normalizarUnidadeParaBusca(unidade)),
  [segmentosPorUnidade]);

  const temMateriasSegmentosCarregadasDaUnidade = useCallback((unidade) =>
    Object.prototype.hasOwnProperty.call(materiasSegmentosPorUnidade, normalizarUnidadeParaBusca(unidade)),
  [materiasSegmentosPorUnidade]);

  const getSeriesPorUnidades = useCallback((unidadesSelecionadas) => {
    if (!unidadesSelecionadas?.length) return [];
    const series = new Set();
    unidadesSelecionadas.forEach((unidade) => {
      getSegmentosPorUnidade(unidade).forEach((segmento) => {
        if (segmento.nome) series.add(String(segmento.nome).trim());
      });
    });
    return [...series].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [getSegmentosPorUnidade]);

  const getTurmasPorUnidadesESeries = useCallback((unidadesSelecionadas, seriesSelecionadas) => {
    if (!unidadesSelecionadas?.length) return [];
    return unidadesSelecionadas.flatMap((unidade) =>
      turmasPorUnidade[normalizarUnidadeParaBusca(unidade)] || []
    );
  }, [turmasPorUnidade]);

  const temTurmasCarregadasDaUnidade = useCallback((unidade) =>
    Object.prototype.hasOwnProperty.call(turmasPorUnidade, normalizarUnidadeParaBusca(unidade)),
  [turmasPorUnidade]);

  const carregandoSegmentosDaUnidade = useCallback((unidade) =>
    Boolean(segmentosCarregando[normalizarUnidadeParaBusca(unidade)]),
  [segmentosCarregando]);

  const carregandoMateriasSegmentosDaUnidade = useCallback((unidade) =>
    Boolean(materiasSegmentosCarregando[normalizarUnidadeParaBusca(unidade)]),
  [materiasSegmentosCarregando]);

  const carregandoTurmasDaUnidade = useCallback((unidade) =>
    Boolean(turmasCarregando[normalizarUnidadeParaBusca(unidade)]),
  [turmasCarregando]);

  const obterErro = useCallback((tipo, unidade, seriesSelecionadas = []) => {
    if (tipo === "unidades") return erros.unidades || "";
    if (tipo === "materias") return erros[`materias:${normalizarUnidadeParaBusca(unidade)}`] || "";
    if (tipo === "segmentos") return erros[`segmentos:${normalizarUnidadeParaBusca(unidade)}`] || "";
    if (tipo === "turmas") return erros[`turmas:${normalizarUnidadeParaBusca(unidade)}`] || "";
    const seriesNormalizadas = [...new Set(normalizarLista(seriesSelecionadas).map(normalizarTexto))].sort();
    const chave = `${normalizarUnidadeParaBusca(unidade)}:${seriesNormalizadas.join("|")}`;
    return erros[`turmas:${chave}`] || "";
  }, [erros]);

  return {
    unidades: unidades.map((item) => String(item.nome || "").trim()).filter(Boolean),
    unidadesDetalhes: unidades,
    carregandoUnidades,
    unidadesCarregadas,
    carregarUnidades,
    carregarSegmentos,
    carregarMateriasSegmentos,
    carregarTurmas,
    getSegmentosPorUnidade,
    getMateriasSegmentosPorUnidade,
    getSegmentosPorMateriaEUnidade,
    temSegmentosCarregadosDaUnidade,
    temMateriasSegmentosCarregadasDaUnidade,
    getSeriesPorUnidades,
    getTurmasPorUnidadesESeries,
    temTurmasCarregadasDaUnidade,
    carregandoSegmentosDaUnidade,
    carregandoMateriasSegmentosDaUnidade,
    carregandoTurmasDaUnidade,
    obterErro,
  };
}
