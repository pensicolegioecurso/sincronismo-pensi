import { useEffect, useMemo, useRef, useState } from "react";
import { Trash2, Search } from "lucide-react";
import Modal from "./Modal";
import { useAuth } from "../../../hooks/useAuth";
import { useFirestorePagination } from "../../../hooks/useFirestorePagination";
import { filtrarRegistrosPorAno } from "../../../utils/anoLetivo";
import { normalizarUnidadeParaBusca } from "../../../utils/turmas";
import { useAnosLetivos } from "../../../hooks/useAnosLetivos";

const TITULOS = {
  turma: "Remover turma",
  unidade: "Remover unidade",
  calendario: "Remover calendário",
};

const fmt = (iso) =>
  iso ? new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR") : "—";

export default function RemoveModal({
  tipo,
  onClose,
  unidades = [],
  calendarios = [],
  excluirTurma,
  excluirUnidadeCompleta,
  excluirCalendario,
  podeExcluirUnidade,
  erro,
  salvando,
}) {
  const TAMANHO_LOTE = 20;
  const { user } = useAuth();
  const [busca, setBusca] = useState("");
  const [limiteGeral, setLimiteGeral] = useState(TAMANHO_LOTE);
  const [limiteTurmas, setLimiteTurmas] = useState(10);
  const [anoSelecionado, setAnoSelecionado] = useState("");
  const [unidadeSelecionada, setUnidadeSelecionada] = useState("");
  const { anosLetivos, carregandoAnos, erroAnos } = useAnosLetivos();
  const listaRef = useRef(null);
  const sentinelaRef = useRef(null);
  const termo = busca.trim().toLocaleLowerCase("pt-BR");
  const limiteVisivel = tipo === "turma" ? limiteTurmas : limiteGeral;
  const {
    items: itensTurmasCarregados,
    loading: carregandoTurmas,
    error: erroTurmas,
    hasMore: temMaisTurmas,
    loadMore: carregarMaisPaginaTurmas,
    reload: recarregarTurmas,
  } = useFirestorePagination({
    uid: user?.uid,
    enabled: tipo === "turma" && Boolean(anoSelecionado && unidadeSelecionada && user?.uid),
    collectionName: "turmas_escolares",
    cachePrefix: "turmas_escolares:",
    cacheKey: "catalogo",
  });
  const turmasDoAno = useMemo(
    () => filtrarRegistrosPorAno(itensTurmasCarregados, anoSelecionado)
      .filter((turma) => normalizarUnidadeParaBusca(turma.unidade) === normalizarUnidadeParaBusca(unidadeSelecionada))
      .sort((a, b) => String(a.turma).localeCompare(String(b.turma), "pt-BR")),
    [itensTurmasCarregados, anoSelecionado, unidadeSelecionada]
  );

  useEffect(() => {
    if (
      tipo === "turma" && anoSelecionado && unidadeSelecionada
      && !carregandoTurmas && temMaisTurmas
      && turmasDoAno.length < limiteVisivel && itensTurmasCarregados.length > 0
    ) {
      carregarMaisPaginaTurmas();
    }
  }, [
    tipo, anoSelecionado, unidadeSelecionada, carregandoTurmas,
    temMaisTurmas, itensTurmasCarregados.length, carregarMaisPaginaTurmas,
    turmasDoAno.length, limiteVisivel,
  ]);

  let itens = [];

  if (tipo === "turma") {
    itens = turmasDoAno.map((t) => ({
        id: t.id,
        titulo: t.turma,
        subtitulo: `${t.serie} · ${t.turno === "M" ? "Manhã" : "Tarde"}`,
        excluir: () => excluirTurma(t, anoSelecionado),
      }));
  }

  if (tipo === "unidade") {
    itens = unidades.map((u) => ({
        id: u,
        titulo: u,
        subtitulo: "Unidade",
        bloqueado: !podeExcluirUnidade,
        excluir: () => excluirUnidadeCompleta(u),
      }));
  }

  if (tipo === "calendario") {
    itens = calendarios.map((c) => ({
      id: c.id,
      titulo: c.nome,
      subtitulo: `${fmt(c.inicio)} até ${fmt(c.fim)}`,
      excluir: () => excluirCalendario(c),
    }));
  }

  if (termo) {
    itens = itens.filter((i) =>
      `${i.titulo} ${i.subtitulo}`.toLocaleLowerCase("pt-BR").includes(termo)
    );
  }

  const itensVisiveis = itens.slice(0, limiteVisivel);

  useEffect(() => {
    if (listaRef.current) listaRef.current.scrollTop = 0;
  }, [tipo, termo, anoSelecionado, unidadeSelecionada]);

  useEffect(() => {
    if (tipo === "turma") return undefined;
    const raiz = listaRef.current;
    const sentinela = sentinelaRef.current;
    if (!raiz || !sentinela || itensVisiveis.length >= itens.length) return undefined;
    const observer = new IntersectionObserver(([entrada]) => {
      if (entrada.isIntersecting) setLimiteGeral((atual) => Math.min(itens.length, atual + TAMANHO_LOTE));
    }, { root: raiz, rootMargin: "120px" });
    observer.observe(sentinela);
    return () => observer.disconnect();
  }, [tipo, itens.length, itensVisiveis.length]);

  const carregarMaisTurmas = () => {
    setLimiteTurmas((atual) => atual + 10);
    if (turmasDoAno.length <= limiteVisivel && temMaisTurmas) {
      carregarMaisPaginaTurmas();
    }
  };

  return (
    <Modal titulo={TITULOS[tipo] || "Remover"} tamanho="max-w-xl" onClose={onClose}>
      <div className="space-y-3 p-5">
        {erro && (
          <p className="rounded-lg border-2 border-red-300 bg-red-50 p-2 text-xs font-bold text-red-700">
            {erro}
          </p>
        )}

        <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2.5">
          <Search size={16} className="text-gray-400" />
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar..."
            className="flex-1 bg-transparent text-sm font-semibold outline-none"
          />
        </div>

        {tipo === "turma" && (
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="space-y-1 text-xs font-semibold text-gray-600">
              <span>Ano letivo</span>
              <select
                value={anoSelecionado}
                onChange={(event) => {
                  setAnoSelecionado(event.target.value);
                  setUnidadeSelecionada("");
                  setLimiteTurmas(10);
                }}
                disabled={carregandoAnos || anosLetivos.length === 0}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-medium text-gray-800"
              >
                <option value="">{carregandoAnos ? "Carregando anos…" : erroAnos || "Selecione o ano"}</option>
                {anosLetivos.map((ano) => <option key={ano} value={ano}>{ano}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs font-semibold text-gray-600">
              <span>Unidade</span>
              <select
                value={unidadeSelecionada}
                onChange={(event) => {
                  setUnidadeSelecionada(event.target.value);
                  setLimiteTurmas(10);
                }}
                disabled={!anoSelecionado}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-medium text-gray-800 disabled:opacity-50"
              >
                <option value="">Selecione a unidade</option>
                {unidades.map((unidade) => <option key={unidade} value={unidade}>{unidade}</option>)}
              </select>
            </label>
          </div>
        )}

        <div ref={listaRef} className="max-h-[50vh] space-y-2 overflow-y-auto">
          {tipo === "turma" && !anoSelecionado ? (
            <p className="rounded-xl border-2 border-dashed border-gray-300 p-6 text-center text-xs font-bold text-gray-400">
              Selecione o ano letivo para continuar.
            </p>
          ) : tipo === "turma" && !unidadeSelecionada ? (
            <p className="rounded-xl border-2 border-dashed border-gray-300 p-6 text-center text-xs font-bold text-gray-400">
              Selecione uma unidade para carregar as turmas.
            </p>
          ) : tipo === "turma" && carregandoTurmas && itens.length === 0 ? (
            <p className="py-6 text-center text-xs font-semibold text-gray-500">Carregando turmas…</p>
          ) : tipo === "turma" && erroTurmas && itens.length === 0 ? (
            <button type="button" onClick={recarregarTurmas} className="w-full py-6 text-xs font-semibold text-red-600">
              Não foi possível carregar. Tentar novamente
            </button>
          ) : itens.length === 0 ? (
            <p className="rounded-xl border-2 border-dashed border-gray-300 p-6 text-center text-xs font-bold text-gray-400">
              Nada encontrado.
            </p>
          ) : (
            itensVisiveis.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-3 rounded-xl border border-gray-100 bg-white p-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-black">{item.titulo}</p>
                  <p className="mt-0.5 truncate text-[10px] font-semibold text-gray-500">
                    {item.subtitulo}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={item.excluir}
                  disabled={salvando || item.bloqueado}
                  title="Excluir"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-gray-400 transition hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))
          )}
          {itensVisiveis.length < itens.length && <div ref={sentinelaRef} className="h-2" aria-hidden="true" />}
          {tipo === "turma" && anoSelecionado && unidadeSelecionada
            && (itensVisiveis.length < itens.length || temMaisTurmas) && (
              <button
                type="button"
                onClick={carregarMaisTurmas}
                disabled={carregandoTurmas}
                className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-xs font-semibold text-gray-600 disabled:opacity-50"
              >
                {carregandoTurmas ? "Carregando…" : "Carregar mais"}
              </button>
            )}
          {tipo === "turma" && erroTurmas && itens.length > 0 && (
            <button type="button" onClick={recarregarTurmas} className="w-full py-2 text-xs font-semibold text-red-600">
              Falha ao carregar mais. Tentar novamente
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
