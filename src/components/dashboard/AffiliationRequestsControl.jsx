import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Check, ChevronDown, Filter, Loader2, Search, UserRound, X } from "lucide-react";
import { collection, documentId, getCountFromServer, limit, onSnapshot, orderBy, query, startAfter, where } from "firebase/firestore";
import { db } from "../../services/firebase";
import { getCachedData, saveCachedData } from "../../services/cache/cacheService";
import {
  chaveItemSolicitacao,
  obterItensSolicitacao,
  revisarItemSolicitacaoVinculo,
} from "../../services/teacherAffiliationRequests";
import BottomSheetHandle from "./BottomSheetHandle";
import CountBadge from "./CountBadge";

const SOLICITACOES_POR_PAGINA = 20;

function dataDaSolicitacao(valor) {
  const data = valor?.toDate ? valor.toDate() : valor ? new Date(valor) : null;
  return data && !Number.isNaN(data.getTime())
    ? data.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })
    : "Data indisponível";
}

function timestampSolicitacao(valor) {
  if (typeof valor?.toMillis === "function") return valor.toMillis();
  if (valor instanceof Date) return valor.getTime();
  const timestamp = new Date(valor || 0).getTime();
  return Number.isNaN(timestamp) ? 0 : timestamp;
}

function normalizarTexto(valor) {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLocaleLowerCase("pt-BR");
}

function itensPendentes(solicitacao) {
  if (solicitacao.status !== "pending") return [];
  const revisados = new Set((Array.isArray(solicitacao.itensRevisados) ? solicitacao.itensRevisados : [])
    .map((item) => item.itemId));
  return obterItensSolicitacao(solicitacao)
    .map((item) => ({ ...item, itemId: chaveItemSolicitacao(item) }))
    .filter((item) => !revisados.has(item.itemId));
}

function opcoesUnicas(valores) {
  return [...new Set(valores.filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

export default function AffiliationRequestsControl({ user, canReview = false, inline = false, open = false, onClose, onCountChange }) {
  const [solicitacoes, setSolicitacoes] = useState([]);
  const [aberto, setAberto] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [temMais, setTemMais] = useState(true);
  const [erro, setErro] = useState("");
  const [acaoId, setAcaoId] = useState("");
  const [contagemPendentes, setContagemPendentes] = useState(0);
  const [quantidadeVisivel, setQuantidadeVisivel] = useState(SOLICITACOES_POR_PAGINA);
  const [busca, setBusca] = useState("");
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [unidadeFiltro, setUnidadeFiltro] = useState("");
  const [serieFiltro, setSerieFiltro] = useState("");
  const [turmaFiltro, setTurmaFiltro] = useState("");
  const filtroRef = useRef(null);
  const sentinelaRef = useRef(null);
  const solicitacoesRef = useRef([]);
  const metadataRef = useRef({});
  const quantidadeVisivelRef = useRef(SOLICITACOES_POR_PAGINA);
  const paginaDadosRef = useRef(new Map());
  const maisPaginasRef = useRef(new Map());
  const cursorPaginasRef = useRef(new Map());
  const listenersPaginasRef = useRef(new Map());
  const proximaPaginaRef = useRef(1);
  const sessaoRef = useRef(0);
  const carregandoPaginaRef = useRef(null);
  const uid = user?.uid;
  const chaveCache = "requests:affiliation";
  const visivel = canReview && (inline ? open : aberto);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (filtroRef.current && !filtroRef.current.contains(event.target)) setFiltrosAbertos(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const aplicarSnapshotPagina = useCallback((indice, snapshot, sessao) => {
    if (sessao !== sessaoRef.current) return;
    const pagina = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    paginaDadosRef.current.set(indice, pagina);
    maisPaginasRef.current.set(indice, snapshot.size === SOLICITACOES_POR_PAGINA);
    const ultimo = snapshot.docs[snapshot.docs.length - 1];
    if (ultimo) {
      cursorPaginasRef.current.set(indice + 1, { createdAt: ultimo.get("createdAt"), id: ultimo.id });
    } else {
      cursorPaginasRef.current.delete(indice + 1);
    }

    if (snapshot.size < SOLICITACOES_POR_PAGINA) {
      for (const [indicePosterior, detener] of listenersPaginasRef.current) {
        if (indicePosterior > indice) {
          detener();
          listenersPaginasRef.current.delete(indicePosterior);
          if (carregandoPaginaRef.current === indicePosterior) {
            carregandoPaginaRef.current = null;
            setCarregandoMais(false);
          }
        }
      }
      for (const indicePosterior of paginaDadosRef.current.keys()) {
        if (indicePosterior > indice) paginaDadosRef.current.delete(indicePosterior);
      }
      for (const indicePosterior of maisPaginasRef.current.keys()) {
        if (indicePosterior > indice) maisPaginasRef.current.delete(indicePosterior);
      }
      for (const indiceCursor of cursorPaginasRef.current.keys()) {
        if (indiceCursor > indice + 1) cursorPaginasRef.current.delete(indiceCursor);
      }
      proximaPaginaRef.current = indice + 1;
    }

    const porId = new Map();
    [...paginaDadosRef.current.entries()]
      .sort(([a], [b]) => a - b)
      .forEach(([, itens]) => itens.forEach((item) => {
        if (!porId.has(item.id)) porId.set(item.id, item);
      }));
    const lista = [...porId.values()].sort((a, b) =>
      timestampSolicitacao(a.createdAt) - timestampSolicitacao(b.createdAt) || a.id.localeCompare(b.id)
    );
    solicitacoesRef.current = lista;
    setSolicitacoes(lista);
    const limiteVisivel = (indice + 1) * SOLICITACOES_POR_PAGINA;
    const visiveis = Math.min(lista.length, Math.max(quantidadeVisivelRef.current, limiteVisivel));
    quantidadeVisivelRef.current = visiveis;
    setQuantidadeVisivel(visiveis);
    const ultimaPagina = Math.max(...maisPaginasRef.current.keys());
    metadataRef.current = { ...metadataRef.current, hasMore: maisPaginasRef.current.get(ultimaPagina) === true };
    setTemMais(metadataRef.current.hasMore);
    setCarregando(false);
    if (carregandoPaginaRef.current === indice) {
      carregandoPaginaRef.current = null;
      setCarregandoMais(false);
    }
    saveCachedData(uid, chaveCache, lista, metadataRef.current);
  }, [uid]);

  useEffect(() => {
    if (!uid || !canReview) return undefined;
    let active = true;
    getCountFromServer(query(
      collection(db, "solicitacoes_vinculo_professor"),
      where("status", "==", "pending")
    )).then((resultado) => {
      if (active) setContagemPendentes(resultado.data().count);
    }).catch((error) => {
      console.error("Erro ao atualizar a contagem de solicitações:", error);
      if (active) setErro("Não foi possível atualizar o número de solicitações.");
    });
    return () => { active = false; };
  }, [uid, canReview]);

  useEffect(() => {
    onCountChange?.(canReview ? contagemPendentes : 0);
  }, [canReview, contagemPendentes, onCountChange]);

  useEffect(() => {
    if (!uid || !visivel) return undefined;
    const sessao = ++sessaoRef.current;
    const listenersDaSessao = listenersPaginasRef.current;
    carregandoPaginaRef.current = null;
    setCarregando(true);
    setCarregandoMais(false);
    setErro("");
    async function iniciar() {
      try {
        const cached = await getCachedData(uid, chaveCache);
        if (sessao !== sessaoRef.current) return;
        const dadosCache = (cached?.data || []).slice()
          .sort((a, b) => timestampSolicitacao(a.createdAt) - timestampSolicitacao(b.createdAt) || a.id.localeCompare(b.id));
        paginaDadosRef.current.clear();
        maisPaginasRef.current.clear();
        cursorPaginasRef.current.clear();
        listenersDaSessao.clear();
        proximaPaginaRef.current = 1;
        for (let inicio = 0; inicio < dadosCache.length; inicio += SOLICITACOES_POR_PAGINA) {
          const indicePagina = Math.floor(inicio / SOLICITACOES_POR_PAGINA);
          const pagina = dadosCache.slice(inicio, inicio + SOLICITACOES_POR_PAGINA);
          paginaDadosRef.current.set(indicePagina, pagina);
          const ultimo = pagina[pagina.length - 1];
          if (ultimo) cursorPaginasRef.current.set(indicePagina + 1, { createdAt: ultimo.createdAt, id: ultimo.id });
        }
        solicitacoesRef.current = dadosCache;
        setSolicitacoes(dadosCache);
        metadataRef.current = cached?.metadata || {};
        quantidadeVisivelRef.current = Math.min(SOLICITACOES_POR_PAGINA, dadosCache.length);
        setQuantidadeVisivel(quantidadeVisivelRef.current);
        setTemMais(dadosCache.length > SOLICITACOES_POR_PAGINA || cached?.metadata?.hasMore !== false);
        setCarregando(!cached);

        const consulta = query(
          collection(db, "solicitacoes_vinculo_professor"),
          where("status", "==", "pending"),
          orderBy("createdAt", "asc"),
          orderBy(documentId(), "asc"),
          limit(SOLICITACOES_POR_PAGINA)
        );
        const stopPrimeiraPagina = onSnapshot(consulta, (snapshot) => {
          aplicarSnapshotPagina(0, snapshot, sessao);
        }, (error) => {
          console.error("Erro ao acompanhar solicitações pendentes:", error);
          if (sessao === sessaoRef.current) {
            setErro("Não foi possível atualizar as solicitações.");
            setCarregando(false);
          }
        });
        listenersDaSessao.set(0, stopPrimeiraPagina);
      } catch (error) {
        console.error("Erro ao carregar solicitações de vínculo:", error);
        if (sessao === sessaoRef.current) {
          setErro("Não foi possível carregar as solicitações. Confira seu acesso e tente novamente.");
          setCarregando(false);
        }
      }
    }
    iniciar();
    return () => {
      if (sessao === sessaoRef.current) sessaoRef.current++;
      listenersDaSessao.forEach((stop) => stop());
      listenersDaSessao.clear();
    };
  }, [uid, visivel, aplicarSnapshotPagina]);

  const carregarProximaPagina = useCallback(() => {
    if (!uid || carregandoMais || !temMais || !quantidadeVisivelRef.current) return;
    const indicePagina = proximaPaginaRef.current;
    const cursor = cursorPaginasRef.current.get(indicePagina);
    if (!cursor?.createdAt) {
      setErro("Nao foi possivel continuar a paginação das solicitações.");
      setTemMais(false);
      return;
    }
    setCarregandoMais(true);
    carregandoPaginaRef.current = indicePagina;
    const consulta = query(
      collection(db, "solicitacoes_vinculo_professor"),
      where("status", "==", "pending"),
      orderBy("createdAt", "asc"),
      orderBy(documentId(), "asc"),
      startAfter(cursor.createdAt, cursor.id),
      limit(SOLICITACOES_POR_PAGINA)
    );
    const sessao = sessaoRef.current;
    const stop = onSnapshot(consulta, (snapshot) => {
      aplicarSnapshotPagina(indicePagina, snapshot, sessao);
    }, (error) => {
      console.error("Erro ao acompanhar próxima página de solicitações:", error);
      if (sessao === sessaoRef.current) {
        setErro("Não foi possível carregar mais solicitações.");
        carregandoPaginaRef.current = null;
        setCarregandoMais(false);
        setTemMais(false);
      }
    });
    listenersPaginasRef.current.set(indicePagina, stop);
    proximaPaginaRef.current = indicePagina + 1;
  }, [uid, carregandoMais, temMais, aplicarSnapshotPagina]);

  useEffect(() => {
    const sentinela = sentinelaRef.current;
    if (!visivel || !sentinela || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) carregarProximaPagina();
    }, { rootMargin: "200px" });
    observer.observe(sentinela);
    return () => observer.disconnect();
  }, [visivel, carregarProximaPagina, temMais, solicitacoes.length, quantidadeVisivel]);

  const itensCarregados = useMemo(() => solicitacoes.flatMap((solicitacao) => {
    const pendentes = itensPendentes(solicitacao);
    return pendentes.map((item) => ({
      ...item,
      solicitacao,
      quantidadePendentes: pendentes.length,
    }));
  }), [solicitacoes]);
  const itensDeTurma = itensCarregados.filter((item) => item.tipo === "turma");
  const unidadesFiltro = opcoesUnicas(itensDeTurma.map((item) => item.unidade));
  const seriesFiltro = opcoesUnicas(itensDeTurma
    .filter((item) => !unidadeFiltro || normalizarTexto(item.unidade) === normalizarTexto(unidadeFiltro))
    .map((item) => item.serie));
  const turmasFiltro = opcoesUnicas(itensDeTurma
    .filter((item) => (!unidadeFiltro || normalizarTexto(item.unidade) === normalizarTexto(unidadeFiltro))
      && (!serieFiltro || normalizarTexto(item.serie) === normalizarTexto(serieFiltro)))
    .map((item) => item.nome));
  const termoBusca = normalizarTexto(busca);
  const temFiltroAtivo = Boolean(termoBusca || unidadeFiltro || serieFiltro || turmaFiltro);
  const pedidosFiltrados = solicitacoes
    .slice(0, quantidadeVisivel)
    .flatMap((solicitacao) => {
      const pendentes = itensPendentes(solicitacao);
      return pendentes.map((item) => ({
        ...item,
        solicitacao,
        quantidadePendentes: pendentes.length,
      }));
    })
    .filter((item) => {
      const requestText = normalizarTexto([
        item.solicitacao.professorNome,
        item.solicitacao.professorEmail,
        item.nome,
        item.materiaNome,
        item.unidade,
        item.serie,
      ].join(" "));
      if (termoBusca && !requestText.includes(termoBusca)) return false;
      if (unidadeFiltro || serieFiltro || turmaFiltro) {
        if (item.tipo !== "turma") return false;
        if (unidadeFiltro && normalizarTexto(item.unidade) !== normalizarTexto(unidadeFiltro)) return false;
        if (serieFiltro && normalizarTexto(item.serie) !== normalizarTexto(serieFiltro)) return false;
        if (turmaFiltro && normalizarTexto(item.nome) !== normalizarTexto(turmaFiltro)) return false;
      }
      return true;
    });

  const revisar = async (solicitacao, item, aprovar) => {
    setErro("");
    const idAcao = `${solicitacao.id}:${item.itemId}`;
    setAcaoId(idAcao);
    try {
      await revisarItemSolicitacaoVinculo(solicitacao.id, user.uid, item, aprovar, user.nome);
      const revisao = {
        itemId: item.itemId,
        tipo: item.tipo,
        unidade: item.unidade || "",
        nome: item.nome,
        serie: item.serie || "",
        key: item.key || "",
        status: aprovar ? "approved" : "rejected",
        reviewedBy: user.uid,
      };
      solicitacoesRef.current = solicitacoesRef.current.flatMap((atual) => {
        if (atual.id !== solicitacao.id) return [atual];
        if (item.quantidadePendentes <= 1) return [];
        return [{
          ...atual,
          itensRevisados: [...(Array.isArray(atual.itensRevisados) ? atual.itensRevisados : []), revisao],
        }];
      });
      setSolicitacoes(solicitacoesRef.current);
      await saveCachedData(uid, chaveCache, solicitacoesRef.current, metadataRef.current);
      if (item.quantidadePendentes <= 1) {
        setContagemPendentes((count) => Math.max(0, count - 1));
      }
    } catch (error) {
      console.error("Erro ao revisar solicitação de vínculo:", error);
      setErro(error.message || "Não foi possível registrar a decisão.");
    } finally {
      setAcaoId("");
    }
  };

  const painel = (
    <section role={inline ? "region" : "dialog"} aria-modal={inline ? undefined : "true"} aria-labelledby="affiliation-requests-title" className={inline ? "flex min-h-[740px] w-full flex-col p-5" : "flex max-h-[94dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-[28px] bg-white font-sans shadow-2xl sm:rounded-3xl"}>
      {!inline && <BottomSheetHandle onClose={() => setAberto(false)} />}
      <header className="shrink-0 pb-5">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 id="affiliation-requests-title" className="text-2xl font-bold tracking-tight text-gray-900">Solicitações</h2>
            <p className="mt-1 text-sm text-gray-500">Aprove ou rejeite cada pedido individualmente.</p>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-3">
          <div className="relative shrink-0" ref={filtroRef}>
            <button
              type="button"
              onClick={() => setFiltrosAbertos((atual) => !atual)}
              aria-expanded={filtrosAbertos}
              aria-label="Filtros das solicitações"
              title="Filtros"
              className="flex h-10 w-10 items-center justify-center rounded-lg bg-gray-900 text-white transition-colors hover:bg-black"
            >
              <Filter size={18} />
            </button>
            {filtrosAbertos && (
              <div className="absolute left-0 top-full z-50 mt-2 max-h-[70vh] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-gray-200 bg-white p-4 shadow-lg">
                <label className="mb-4 block">
                  <span className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-gray-400">Unidade</span>
                  <span className="relative block">
                    <select
                      value={unidadeFiltro}
                      onChange={(event) => {
                        setUnidadeFiltro(event.target.value);
                        setSerieFiltro("");
                        setTurmaFiltro("");
                      }}
                      className="w-full appearance-none rounded-xl border border-gray-200 bg-gray-50 p-2.5 pr-9 text-sm font-semibold text-gray-700 outline-none transition focus:border-gray-400 focus:bg-white"
                    >
                      <option value="">Todas as unidades</option>
                      {unidadesFiltro.map((unidade) => <option key={unidade} value={unidade}>{unidade}</option>)}
                    </select>
                    <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  </span>
                </label>
                <label className="mb-4 block">
                  <span className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-gray-400">Série</span>
                  <span className="relative block">
                    <select
                      value={serieFiltro}
                      onChange={(event) => {
                        setSerieFiltro(event.target.value);
                        setTurmaFiltro("");
                      }}
                      className="w-full appearance-none rounded-xl border border-gray-200 bg-gray-50 p-2.5 pr-9 text-sm font-semibold text-gray-700 outline-none transition focus:border-gray-400 focus:bg-white"
                    >
                      <option value="">Todas as séries</option>
                      {seriesFiltro.map((serie) => <option key={serie} value={serie}>{serie}</option>)}
                    </select>
                    <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  </span>
                </label>
                <label className="block">
                  <span className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-gray-400">Turma</span>
                  <span className="relative block">
                    <select
                      value={turmaFiltro}
                      onChange={(event) => setTurmaFiltro(event.target.value)}
                      className="w-full appearance-none rounded-xl border border-gray-200 bg-gray-50 p-2.5 pr-9 text-sm font-semibold text-gray-700 outline-none transition focus:border-gray-400 focus:bg-white"
                    >
                      <option value="">Todas as turmas</option>
                      {turmasFiltro.map((turma) => <option key={turma} value={turma}>{turma}</option>)}
                    </select>
                    <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  </span>
                </label>
                {temFiltroAtivo && (
                  <button
                    type="button"
                    onClick={() => {
                      setBusca("");
                      setUnidadeFiltro("");
                      setSerieFiltro("");
                      setTurmaFiltro("");
                    }}
                    className="mt-4 w-full rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-600 transition hover:bg-gray-50"
                  >
                    Limpar filtros
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="group relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute inset-y-0 left-3 my-auto text-gray-400 transition-colors group-focus-within:text-gray-900" size={17} />
            <input
              type="search"
              value={busca}
              onChange={(event) => setBusca(event.target.value)}
              placeholder="Pesquisar por nome ou e-mail..."
              className="h-10 w-full rounded-full border border-transparent bg-gray-100/80 pl-10 pr-10 text-sm font-medium text-gray-900 outline-none transition-all placeholder:text-gray-400 hover:bg-gray-100 focus:border-gray-300 focus:bg-white focus:ring-4 focus:ring-gray-100"
            />
            {busca && (
              <button
                type="button"
                onClick={() => setBusca("")}
                aria-label="Limpar pesquisa"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-gray-400 transition hover:bg-gray-200 hover:text-gray-700"
              >
                <X size={14} strokeWidth={2.5} />
              </button>
            )}
          </div>
        </div>
      </header>

      <div className={`min-h-0 flex-1 overflow-y-auto ${inline ? "" : "p-4 sm:p-6 max-h-[70dvh]"}`}>
        {erro && <div role="alert" className="flex gap-2 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-800"><AlertCircle size={17} className="mt-0.5 shrink-0" />{erro}</div>}
        {carregando ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm font-semibold text-gray-500"><Loader2 className="animate-spin" size={18} />Carregando solicitações...</div>
        ) : solicitacoes.length === 0 ? (
          <div className="flex flex-col items-center py-12 text-center text-gray-500">
            <p className="text-sm">Novos pedidos aparecerão aqui.</p>
          </div>
        ) : pedidosFiltrados.length === 0 ? (
          <p className="py-12 text-center text-sm text-gray-500">Nenhuma solicitação corresponde à pesquisa ou aos filtros.</p>
        ) : pedidosFiltrados.map((pedido) => {
          const solicitacao = pedido.solicitacao;
          const item = pedido;
          const idAcao = `${solicitacao.id}:${item.itemId}`;
          return <article key={idAcao} className="flex w-full items-start gap-3 border-b border-gray-50 px-5 py-4 text-left">
            <span className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-700"><UserRound size={16} /></span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                <h3 className="text-sm font-bold text-gray-900">{solicitacao.professorNome || "Professor"}</h3>
                <span className="text-[11px] text-gray-400">{dataDaSolicitacao(solicitacao.createdAt)}</span>
              </div>
              <p className="mt-1 text-sm leading-relaxed text-gray-600">{solicitacao.professorEmail || "E-mail não informado"}</p>
              <div className="mt-3 rounded-xl bg-gray-50 px-3 py-2.5">
                <p className="text-[10px] font-medium uppercase tracking-wider text-gray-500">
                  {item.tipo === "turma" ? "Turma solicitada" : "Matéria solicitada"}
                </p>
                <p className="mt-1 text-sm font-semibold text-gray-900">{item.nome}</p>
                {item.tipo === "turma" && (
                  <p className="mt-1 text-xs text-gray-600">
                    {[item.unidade, item.serie, item.materiaNome ? `Matéria: ${item.materiaNome}` : ""].filter(Boolean).join(" · ")}
                  </p>
                )}
              </div>

              <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-gray-100 pt-3">
                {solicitacao.professorUid === user.uid && (
                  <p className="mr-auto text-xs font-semibold text-rose-700">Outra pessoa deve analisar esta solicitação.</p>
                )}
                <button type="button" disabled={!!acaoId || solicitacao.professorUid === user.uid} onClick={() => revisar(solicitacao, pedido, false)} className="rounded-xl border border-gray-200 px-4 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                  {acaoId === idAcao ? <Loader2 className="animate-spin" size={15} /> : "Rejeitar"}
                </button>
                <button type="button" disabled={!!acaoId || solicitacao.professorUid === user.uid} onClick={() => revisar(solicitacao, pedido, true)} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50">
                  {acaoId === idAcao ? <Loader2 className="animate-spin" size={15} /> : <><Check size={14} />Aprovar</>}
                </button>
              </div>
            </div>
          </article>;
        })}
        {temMais && solicitacoes.length > 0 && <div ref={sentinelaRef} className="flex min-h-10 items-center justify-center">{carregandoMais && <Loader2 className="animate-spin text-gray-400" size={18} />}</div>}
      </div>
    </section>
  );

  return (
    <>
      {!inline && (
        <button type="button" onClick={() => setAberto(true)} className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-800 shadow-sm transition hover:bg-gray-50" aria-label={`Solicitações de vínculo${contagemPendentes ? `: ${contagemPendentes} pendentes` : ""}`}>
          <UserRound size={18} />
          <CountBadge count={contagemPendentes} className="absolute -right-1 -top-1" />
        </button>
      )}

      {inline ? (open && painel) : aberto && createPortal(
        <div className="fixed inset-0 z-[1000] flex items-end justify-center bg-gray-950/45 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={(event) => { if (event.target === event.currentTarget) setAberto(false); }}>
          {painel}
        </div>,
        document.body
      )}
    </>
  );
}
