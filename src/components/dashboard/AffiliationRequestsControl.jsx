import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Check, Clock3, Loader2, UserRound } from "lucide-react";
import { collection, documentId, getCountFromServer, limit, onSnapshot, orderBy, query, startAfter, where } from "firebase/firestore";
import { db } from "../../services/firebase";
import { getCachedData, saveCachedData } from "../../services/cache/cacheService";
import { revisarSolicitacaoVinculo } from "../../services/teacherAffiliationRequests";
import BottomSheetHandle from "./BottomSheetHandle";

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

  const revisar = async (solicitacao, aprovar) => {
    setErro("");
    setAcaoId(solicitacao.id);
    try {
      await revisarSolicitacaoVinculo(solicitacao.id, user.uid, aprovar, user.nome);
      solicitacoesRef.current = solicitacoesRef.current.filter((item) => item.id !== solicitacao.id);
      setSolicitacoes(solicitacoesRef.current);
      await saveCachedData(uid, chaveCache, solicitacoesRef.current, metadataRef.current);
      setContagemPendentes((count) => Math.max(0, count - 1));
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
      <header className="flex shrink-0 items-center gap-3 pb-6">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gray-100 text-gray-800"><UserRound size={20} /></span>
        <div className="min-w-0 flex-1">
          <h2 id="affiliation-requests-title" className="text-2xl font-bold tracking-tight text-gray-950">Solicitações de vínculo</h2>
          <p className="mt-1 text-sm text-gray-500">Apenas Admin e Núcleo podem aprovar ou rejeitar.</p>
        </div>
      </header>

      <div className={`min-h-0 flex-1 space-y-3 overflow-y-auto ${inline ? "" : "p-4 sm:p-6 max-h-[70dvh]"}`}>
        {erro && <div role="alert" className="flex gap-2 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-800"><AlertCircle size={17} className="mt-0.5 shrink-0" />{erro}</div>}
        {carregando ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm font-semibold text-gray-500"><Loader2 className="animate-spin" size={18} />Carregando solicitações...</div>
        ) : solicitacoes.length === 0 ? (
          <div className="flex flex-col items-center py-12 text-center text-gray-500">
            <Check size={30} className="mb-2 text-emerald-600" />
            <p className="font-bold text-gray-800">Nenhuma solicitação pendente</p>
            <p className="mt-1 text-xs">Novos pedidos aparecerão aqui.</p>
          </div>
        ) : solicitacoes.slice(0, quantidadeVisivel).map((solicitacao) => (
          <article key={solicitacao.id} className="rounded-2xl border border-gray-200 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-black text-gray-900">{solicitacao.professorNome || "Professor"}</h3>
                <p className="mt-0.5 text-xs text-gray-500">{solicitacao.professorEmail || ""}</p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-800"><Clock3 size={12} />{dataDaSolicitacao(solicitacao.createdAt)}</span>
            </div>

            {!!solicitacao.turmasSolicitadas?.length && (
              <div className="mt-4">
                <p className="mb-2 text-[10px] font-black uppercase tracking-wider text-gray-500">Turmas solicitadas</p>
                <div className="space-y-2">
                  {solicitacao.turmasSolicitadas.map((grupo, index) => (
                    <div key={`${grupo.unidade}-${index}`} className="rounded-xl bg-gray-50 px-3 py-2">
                      <p className="text-xs font-bold text-gray-800">{grupo.unidade}</p>
                      <p className="mt-1 text-xs text-gray-600">{(grupo.turmas || []).map((turma) => `${turma.nome}${turma.serie ? ` (${turma.serie})` : ""}`).join(", ")}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {!!solicitacao.disciplinasSolicitadas?.length && (
              <div className="mt-4">
                <p className="mb-2 text-[10px] font-black uppercase tracking-wider text-gray-500">Matérias solicitadas</p>
                <p className="text-sm font-semibold text-gray-800">{solicitacao.disciplinasSolicitadas.map((item) => typeof item === "string" ? item : item?.nome || item?.key || "").filter(Boolean).join(", ")}</p>
              </div>
            )}

            <div className="mt-4 flex justify-end gap-2 border-t border-gray-100 pt-3">
              {solicitacao.professorUid === user.uid && (
                <p className="mr-auto text-xs font-semibold text-rose-700">Outra pessoa deve analisar esta solicitação.</p>
              )}
              <button type="button" disabled={!!acaoId || solicitacao.professorUid === user.uid} onClick={() => revisar(solicitacao, false)} className="rounded-xl border border-gray-200 px-4 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                {acaoId === solicitacao.id ? <Loader2 className="animate-spin" size={15} /> : "Rejeitar"}
              </button>
              <button type="button" disabled={!!acaoId || solicitacao.professorUid === user.uid} onClick={() => revisar(solicitacao, true)} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50">
                {acaoId === solicitacao.id ? <Loader2 className="animate-spin" size={15} /> : <><Check size={14} />Aprovar</>}
              </button>
            </div>
          </article>
        ))}
        {temMais && solicitacoes.length > 0 && <div ref={sentinelaRef} className="flex min-h-10 items-center justify-center">{carregandoMais && <Loader2 className="animate-spin text-gray-400" size={18} />}</div>}
      </div>
    </section>
  );

  return (
    <>
      {!inline && (
        <button type="button" onClick={() => setAberto(true)} className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-800 shadow-sm transition hover:bg-gray-50" aria-label={`Solicitações de vínculo${contagemPendentes ? `: ${contagemPendentes} pendentes` : ""}`}>
          <UserRound size={18} />
          {contagemPendentes > 0 && <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-black text-white">{contagemPendentes}</span>}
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
