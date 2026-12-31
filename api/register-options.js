import {
  firestoreListCollection,
  getFirebaseAdminConfig,
  runFirestoreTransaction,
} from "../server/firebaseAdminRest.js";

function enviar(res, status, body) {
  res.setHeader(
    "Cache-Control",
    status === 200
      ? "public, s-maxage=900, stale-while-revalidate=3600"
      : "no-store"
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.status(status).json(body);
}

function normalizarTexto(valor) {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("pt-BR");
}

function normalizarLista(valor) {
  if (Array.isArray(valor)) return valor.map((item) => String(item).trim()).filter(Boolean);
  if (typeof valor === "string") return valor.split(",").map((item) => item.trim()).filter(Boolean);
  return [];
}

function normalizarIdSegmento(valor) {
  return String(valor || "").replace(/__\d{4}$/, "");
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return enviar(res, 405, { success: false, message: "Método não permitido." });
  }

  const tipo = String(req.query?.tipo || "").trim();
  const colecaoPorTipo = {
    unidades: "unidades_db",
    segmentos: "segmentos_db",
    turmas: "turmas_escolares",
    materias: "materias_db",
  };
  const colecao = colecaoPorTipo[tipo];
  if (!colecao) {
    return enviar(res, 400, { success: false, message: "Tipo de opção inválido." });
  }
  if ((tipo === "segmentos" || tipo === "turmas") && !String(req.query?.unidade || "").trim()) {
    return enviar(res, 400, { success: false, message: "Selecione uma unidade para carregar estas opções." });
  }
  const config = getFirebaseAdminConfig(process.env);
  if (!config) {
    return enviar(res, 503, {
      success: false,
      message: "Serviço de opções de cadastro não configurado.",
    });
  }

  try {
    const anoLetivo = String(req.query?.anoLetivo || new Date().getFullYear()).trim();
    const anoAtual = String(req.query?.anoAtual || new Date().getFullYear()).trim();
    const filtrarAno = (lista) => {
      const doAno = lista.filter((item) => String(item.data?.anoLetivo || "").trim() === anoLetivo);
      if (doAno.length) return doAno;
      return anoLetivo === anoAtual
        ? lista.filter((item) => !String(item.data?.anoLetivo || "").trim())
        : [];
    };

    let registros = await firestoreListCollection(config, colecao);
    if (tipo === "unidades" || tipo === "segmentos" || tipo === "materias") {
      const garantirAno = async () => {
        const anoAnterior = String(Number(anoLetivo) - 1);
        const doAno = registros.filter((item) => String(item.data?.anoLetivo || "").trim() === anoLetivo);
        const idsDoAno = new Set(doAno.map((item) => item.id));
        const fonte = registros.filter((item) =>
          item.id !== "__catalog__"
          && String(item.data?.anoLetivo || "").trim() === anoAnterior
        );
        const origem = fonte.length
          ? fonte
          : anoLetivo === anoAtual
            ? registros.filter((item) =>
              item.id !== "__catalog__"
              && !String(item.data?.anoLetivo || "").trim()
            )
            : [];
        const faltantes = origem.filter((item) => {
          const base = String(item.id).replace(/__\d{4}$/, "");
          return !idsDoAno.has(`${base}__${anoLetivo}`);
        });
        if (!faltantes.length) return;
        await runFirestoreTransaction(config, async (tx) => {
          faltantes.forEach((item) => {
            const base = String(item.id).replace(/__\d{4}$/, "");
            const dados = { ...item.data, anoLetivo };
            if (colecao === "unidades_db" && Array.isArray(dados.segmentos)) {
              dados.segmentos = dados.segmentos.map((id) =>
                `${String(id).replace(/__\d{4}$/, "")}__${anoLetivo}`
              );
            }
            delete dados.criadoEm;
            delete dados.atualizadoEm;
            tx.set(colecao, `${base}__${anoLetivo}`, dados);
          });
        });
        registros = await firestoreListCollection(config, colecao);
      };
      await garantirAno();
    }

    const registrosDoAno = filtrarAno(registros);
    if (tipo === "unidades") {
      return enviar(res, 200, {
        success: true,
        unidades: registrosDoAno
          .map((item) => ({
            id: item.id,
            nome: String(item.data?.nome || "").trim(),
            segmentos: normalizarLista(item.data?.segmentos),
          }))
          .filter((item) => item.nome)
          .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
      });
    }

    if (tipo === "segmentos") {
      const unidadeNormalizada = normalizarTexto(req.query?.unidade);
      const idsAtribuidos = new Set(normalizarLista(req.query?.segmentosDaUnidade).map(normalizarIdSegmento));
      return enviar(res, 200, {
        success: true,
        segmentos: registrosDoAno
          .map((item) => ({ id: item.id, ...item.data }))
          .filter((item) => {
            if (!item.nome) return false;
            const unidades = normalizarLista(item.unidades);
            const unidadesExcluidas = normalizarLista(item.unidadesExcluidas);
            const todasUnidades = item.todasUnidades === true
              || (item.todasUnidades !== false && unidades.length === 0);
            if (todasUnidades) {
              return !unidadesExcluidas.some((unidade) => normalizarTexto(unidade) === unidadeNormalizada);
            }
            return idsAtribuidos.has(normalizarIdSegmento(item.id))
              || unidades.some((unidade) => normalizarTexto(unidade) === unidadeNormalizada);
          })
          .sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR")),
      });
    }

    if (tipo === "materias") {
      return enviar(res, 200, {
        success: true,
        materias: registrosDoAno
          .filter((item) => item.id !== "__catalog__")
          .map((item) => ({
            key: item.data?.key || item.id,
            nome: item.data?.nome || "",
            ativa: item.data?.ativa !== false,
            anoLetivo: item.data?.anoLetivo,
          }))
          .filter((item) => item.nome && item.ativa)
          .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
        materiasCatalogoInicializado: registros.some((item) => item.id === "__catalog__"),
      });
    }

    const unidadeNormalizada = normalizarTexto(req.query?.unidade);
    return enviar(res, 200, {
      success: true,
      turmas: registrosDoAno
        .map((item) => ({
          id: item.id,
          unidade: String(item.data?.unidade || ""),
          serie: String(item.data?.serie || ""),
          turma: String(item.data?.turma || item.data?.nome || ""),
          ativo: item.data?.ativo !== false,
        }))
        .filter((item) =>
          normalizarTexto(item.unidade) === unidadeNormalizada
          && item.ativo
        ),
    });
  } catch (error) {
    console.error("Erro ao carregar opções públicas:", error);
    return enviar(res, 500, {
      success: false,
      message: "Não foi possível carregar as opções de cadastro.",
    });
  }
}
