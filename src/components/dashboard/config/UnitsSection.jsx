// Arquivo: src/pages/config/UnitsSection.jsx
import { useEffect, useMemo, useState } from "react";
import {
  Building2,
  GraduationCap,
  ChevronDown,
  ChevronUp,
  Trash2,
  Eye,
  EyeOff,
} from "lucide-react";
import { useAuth } from "../../../hooks/useAuth";
import { useFirestorePagination } from "../../../hooks/useFirestorePagination";
import { filtrarRegistrosPorAno } from "../../../utils/anoLetivo";
import { normalizarUnidadeParaBusca } from "../../../utils/turmas";

function TurmasDaUnidade({ unidade, anoLetivo, aberto, excluirTurma, podeExcluirTurma }) {
  const { user } = useAuth();
  const [limitePorFiltro, setLimitePorFiltro] = useState({ chave: "", valor: 10 });
  const chavePaginacao = `${anoLetivo}:${unidade}`;
  const limiteVisivel = limitePorFiltro.chave === chavePaginacao ? limitePorFiltro.valor : 10;
  const {
    items: itensPagina,
    loading: carregando,
    error: erro,
    hasMore: temMais,
    loadMore,
    reload,
  } = useFirestorePagination({
    uid: user?.uid,
    enabled: aberto && Boolean(user?.uid && anoLetivo),
    collectionName: "turmas_escolares",
    cachePrefix: "turmas_escolares:",
    cacheKey: "catalogo",
  });
  const turmas = useMemo(
    () => filtrarRegistrosPorAno(itensPagina, anoLetivo)
      .filter((turma) => normalizarUnidadeParaBusca(turma.unidade) === normalizarUnidadeParaBusca(unidade))
      .sort((a, b) => String(a.turma).localeCompare(String(b.turma), "pt-BR")),
    [itensPagina, anoLetivo, unidade]
  );
  const turmasVisiveis = turmas.slice(0, limiteVisivel);

  useEffect(() => {
    if (aberto && !carregando && temMais && turmas.length < limiteVisivel && itensPagina.length > 0) {
      loadMore();
    }
  }, [aberto, carregando, temMais, itensPagina.length, loadMore, turmas.length, limiteVisivel]);

  const carregarMais = () => {
    const proximoLimite = limiteVisivel + 10;
    setLimitePorFiltro({ chave: chavePaginacao, valor: proximoLimite });
    if (limiteVisivel < turmas.length) {
      return;
    }
    if (temMais) loadMore();
  };

  return (
    <div className="border-t-2 border-black bg-gray-50 p-3">
      {carregando && turmasVisiveis.length === 0 ? (
        <p className="py-3 text-center text-xs font-semibold text-gray-500">Carregando turmas…</p>
      ) : erro && turmasVisiveis.length === 0 ? (
        <button type="button" onClick={reload} className="w-full py-3 text-xs font-semibold text-red-600">
          Não foi possível carregar. Tentar novamente
        </button>
      ) : turmasVisiveis.length === 0 ? (
        <div className="rounded-lg border-2 border-dashed border-gray-300 p-5 text-center">
          <GraduationCap size={24} className="mx-auto mb-2 text-gray-400" />
          <p className="text-xs font-bold text-gray-500">Nenhuma turma cadastrada nesta unidade neste ano.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {turmasVisiveis.map((turma) => (
            <div key={turma.id} className="flex min-w-0 items-center gap-3 rounded-lg border-2 border-gray-200 bg-white p-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-2 border-black bg-green-200">
                <GraduationCap size={19} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="whitespace-normal break-words text-xs font-black text-gray-900">{turma.turma}</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  <span className="rounded-md border border-gray-300 bg-gray-100 px-1.5 py-0.5 text-[9px] font-bold text-gray-600">{turma.serie}</span>
                  <span className="rounded-md border border-gray-300 bg-gray-100 px-1.5 py-0.5 text-[9px] font-bold text-gray-600">{turma.turno === "M" ? "Manhã" : "Tarde"}</span>
                </div>
              </div>
              {podeExcluirTurma && (
                <button
                  type="button"
                  onClick={() => excluirTurma(turma)}
                  title="Excluir turma"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-2 border-black bg-red-100 text-red-700 transition hover:bg-red-200"
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {turmasVisiveis.length < turmas.length || temMais ? (
        <button
          type="button"
          onClick={carregarMais}
          disabled={carregando}
          className="mt-3 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-100 disabled:opacity-50"
        >
          {carregando ? "Carregando…" : "Carregar mais"}
        </button>
      ) : null}
      {erro && turmasVisiveis.length > 0 && (
        <button type="button" onClick={reload} className="mt-2 w-full text-xs font-semibold text-red-600">
          Falha ao carregar mais. Tentar novamente
        </button>
      )}
    </div>
  );
}

export default function UnitsSection({
  unidadesPermitidas,
  anoLetivo,
  ehRegional,
  podeGerenciar,
  podeExcluirTurma,
  podeExcluirUnidade,
  excluirUnidadeCompleta,
  secaoUnidadesVisivel,
  setSecaoUnidadesVisivel,
  unidadesAbertas,
  setUnidadesAbertas,
  excluirTurma,
  buttonClass,
}) {
  const mostrarExcluirTurma =
    typeof podeExcluirTurma === "boolean" ? podeExcluirTurma : podeGerenciar;

  const mostrarExcluirUnidade = podeExcluirUnidade && !ehRegional;

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Building2 size={18} />

            <h2 className="text-lg font-black uppercase">
              Unidades e turmas
            </h2>
          </div>

          <p className="mt-1 text-xs text-gray-500">{unidadesPermitidas.length} unidades disponíveis</p>
        </div>

        <div className="flex flex-wrap gap-2">
          {podeGerenciar && (
            <button
              onClick={() => setSecaoUnidadesVisivel((atual) => !atual)}
              className={`${buttonClass} bg-white`}
            >
              {secaoUnidadesVisivel ? <EyeOff size={14} /> : <Eye size={14} />}
              {secaoUnidadesVisivel ? "Ocultar unidades" : "Exibir unidades"}
            </button>
          )}
        </div>
      </div>

      {secaoUnidadesVisivel && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {unidadesPermitidas
            .map((unidade) => {
              const aberto = unidadesAbertas[unidade] === true;

              return (
                <article
                  key={unidade}
                  className="min-w-0 overflow-hidden rounded-xl border-2 border-black bg-white shadow-[3px_3px_0_#000]"
                >
                  <div className="flex items-center gap-2 p-3">
                    <button
                      onClick={() =>
                        setUnidadesAbertas((atual) => ({
                          ...atual,
                          [unidade]: !aberto,
                        }))
                      }
                      className="flex min-w-0 flex-1 items-center gap-3 text-left transition hover:opacity-80"
                    >
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-2 border-black bg-pensi-yellow">
                        <Building2 size={19} />
                      </div>

                      <div className="min-w-0 flex-1">
                        <h3 className="whitespace-normal break-words text-xs font-black uppercase">
                          {unidade}
                        </h3>

                        <p className="mt-1 text-[10px] font-semibold text-gray-500">
                          {aberto ? "Turmas desta unidade" : "Abrir para ver as turmas"}
                        </p>
                      </div>

                      {aberto ? (
                        <ChevronUp size={17} className="shrink-0" />
                      ) : (
                        <ChevronDown size={17} className="shrink-0" />
                      )}
                    </button>

                    {mostrarExcluirUnidade && (
                      <button
                        onClick={() => excluirUnidadeCompleta(unidade)}
                        title="Excluir unidade"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border-2 border-black bg-red-100 text-red-700 transition hover:bg-red-200"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>

                  {aberto && (
                    <TurmasDaUnidade
                      unidade={unidade}
                      anoLetivo={anoLetivo}
                      aberto={aberto}
                      excluirTurma={excluirTurma}
                      podeExcluirTurma={mostrarExcluirTurma}
                    />
                  )}
                </article>
              );
            })}

          {unidadesPermitidas.length === 0 && (
            <div className="col-span-full rounded-xl border-2 border-dashed border-gray-300 bg-white p-8 text-center">
              <Building2
                size={28}
                className="mx-auto mb-2 text-gray-400"
              />

              <p className="text-sm font-black">
                Nenhuma unidade disponível
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}