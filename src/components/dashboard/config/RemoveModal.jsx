import { useEffect, useMemo, useRef, useState } from "react";
import { Trash2, Search } from "lucide-react";
import Modal from "./Modal";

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
  turmas = [],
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
  const [busca, setBusca] = useState("");
  const [limiteVisivel, setLimiteVisivel] = useState(TAMANHO_LOTE);
  const listaRef = useRef(null);
  const sentinelaRef = useRef(null);
  const termo = busca.trim().toLocaleLowerCase("pt-BR");

  let itens = [];

  if (tipo === "turma") {
    itens = [...turmas]
      .sort(
        (a, b) =>
          String(a.unidade).localeCompare(String(b.unidade), "pt-BR") ||
          String(a.turma).localeCompare(String(b.turma), "pt-BR")
      )
      .map((t) => ({
        id: t.id,
        titulo: t.turma,
        subtitulo: `${t.unidade} · ${t.serie} · ${t.turno === "M" ? "Manhã" : "Tarde"}`,
        excluir: () => excluirTurma(t),
      }));
  }

  if (tipo === "unidade") {
    itens = unidades.map((u) => {
      const qtd = turmas.filter((t) => t.unidade === u).length;
      return {
        id: u,
        titulo: u,
        subtitulo: `${qtd} ${qtd === 1 ? "turma" : "turmas"}`,
        bloqueado: !podeExcluirUnidade,
        excluir: () => excluirUnidadeCompleta(u),
      };
    });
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

  const itensVisiveis = useMemo(() => itens.slice(0, limiteVisivel), [itens, limiteVisivel]);

  useEffect(() => {
    setLimiteVisivel(TAMANHO_LOTE);
    if (listaRef.current) listaRef.current.scrollTop = 0;
  }, [tipo, termo]);

  useEffect(() => {
    const raiz = listaRef.current;
    const sentinela = sentinelaRef.current;
    if (!raiz || !sentinela || itensVisiveis.length >= itens.length) return undefined;
    const observer = new IntersectionObserver(([entrada]) => {
      if (entrada.isIntersecting) setLimiteVisivel((atual) => Math.min(itens.length, atual + TAMANHO_LOTE));
    }, { root: raiz, rootMargin: "120px" });
    observer.observe(sentinela);
    return () => observer.disconnect();
  }, [itens.length, itensVisiveis.length]);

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

        <div ref={listaRef} className="max-h-[50vh] space-y-2 overflow-y-auto">
          {itens.length === 0 ? (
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
        </div>
      </div>
    </Modal>
  );
}
