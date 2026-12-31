import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight, BookOpen, X,
} from "lucide-react";
import { obterEtapasTour } from "./dashboardTourSteps";

export default function DashboardTour({
  role,
  step,
  interactions = {},
  onContinue,
  onSkip,
}) {
  const [rect, setRect] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const etapas = obterEtapasTour(role);
  const etapa = etapas[step] || etapas[0];
  const target = typeof etapa.alvo === "function" ? etapa.alvo(interactions) : etapa.alvo;
  const canContinue = etapa.acao(interactions);
  const viewportWidth = typeof window === "undefined" ? 1024 : window.innerWidth;
  const viewportHeight = typeof window === "undefined" ? 768 : window.innerHeight;

  useEffect(() => {
    if (!target) return undefined;

    let node = null;
    let scrollRequested = false;
    const updateRect = () => {
      if (!node?.isConnected || !node.getClientRects().length) {
        node = [...document.querySelectorAll(`[data-tour-target="${target}"]`)]
          .find((element) => element.getClientRects().length > 0) || null;
      }
      if (!node) {
        setRect(null);
        return;
      }
      const bounds = node.getBoundingClientRect();
      if (!scrollRequested && (bounds.top < 0 || bounds.bottom > window.innerHeight)) {
        scrollRequested = true;
        node.scrollIntoView({ block: "center", behavior: "smooth" });
        return;
      }
      scrollRequested = true;
      setRect({
        top: Math.max(0, bounds.top - 8),
        left: Math.max(0, bounds.left - 8),
        right: Math.min(window.innerWidth, bounds.right + 8),
        bottom: Math.min(window.innerHeight, bounds.bottom + 8),
      });
    };

    const observer = new MutationObserver(updateRect);
    observer.observe(document.body, { childList: true, subtree: true });
    updateRect();
    window.addEventListener("resize", updateRect);
    window.addEventListener("scroll", updateRect, true);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateRect);
      window.removeEventListener("scroll", updateRect, true);
    };
  }, [target]);

  async function runAction(action) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action?.();
    } catch (actionError) {
      console.error("Erro ao avançar o tour guiado:", actionError);
      setError("Não foi possível salvar o tour. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  if (typeof document === "undefined") return null;

  const larguraCard = Math.min(420, viewportWidth - 32);
  const alturaCard = 430;
  const espacamento = 16;
  let boxStyle = { top: "50%", left: "50%", transform: "translate(-50%, -50%)" };
  if (rect) {
    const rightSpace = viewportWidth - rect.right - espacamento;
    const leftSpace = rect.left - espacamento;
    const top = Math.max(16, Math.min(viewportHeight - alturaCard - 16, rect.top));
    if (rightSpace >= larguraCard + espacamento) {
      boxStyle = { top, left: rect.right + espacamento };
    } else if (leftSpace >= larguraCard + espacamento) {
      boxStyle = { top, left: rect.left - larguraCard - espacamento };
    } else {
      const belowSpace = viewportHeight - rect.bottom - espacamento;
      const aboveSpace = rect.top - espacamento;
      const placeBelow = belowSpace >= aboveSpace;
      const availableHeight = Math.max(160, Math.min(alturaCard, placeBelow ? belowSpace : aboveSpace));
      const left = Math.max(16, Math.min(viewportWidth - larguraCard - 16, rect.left));
      boxStyle = {
        top: placeBelow ? rect.bottom + espacamento : Math.max(16, rect.top - availableHeight - espacamento),
        left,
        maxHeight: availableHeight,
      };
    }
  }
  const spotlight = rect
    ? [
        { top: 0, left: 0, width: "100vw", height: rect.top },
        { top: rect.top, left: 0, width: rect.left, height: rect.bottom - rect.top },
        { top: rect.top, left: rect.right, width: viewportWidth - rect.right, height: rect.bottom - rect.top },
        { top: rect.bottom, left: 0, width: "100vw", height: viewportHeight - rect.bottom },
      ]
    : [{ top: 0, left: 0, width: "100vw", height: "100vh" }];

  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[1200000]">
      {spotlight.map((style, index) => (
        <div key={index} aria-hidden="true" className="fixed bg-black/70 backdrop-blur-[1px]" style={{ ...style, pointerEvents: "none" }} />
      ))}
      {rect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed rounded-xl ring-4 ring-yellow-400 ring-offset-2 ring-offset-transparent"
          style={{ top: rect.top, left: rect.left, width: rect.right - rect.left, height: rect.bottom - rect.top }}
        />
      )}
      <section
        role="dialog"
        aria-modal="false"
        aria-labelledby="guided-tour-title"
        className="pointer-events-auto fixed z-[1200003] max-h-[calc(100vh-2rem)] w-[min(420px,calc(100vw-2rem))] overflow-y-auto rounded-3xl border border-gray-200 bg-white p-5 shadow-2xl sm:p-6"
        style={boxStyle}
      >
        <header className="mb-4 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-950 text-white">
              <etapa.Icon size={18} />
            </span>
            <div>
              <h2 id="guided-tour-title" className="mt-1 text-lg font-bold text-gray-950">{etapa.titulo}</h2>
              <p className="mt-0.5 text-[11px] font-medium text-gray-400">Etapa {step + 1} de {etapas.length}</p>
            </div>
          </div>
          <button type="button" onClick={() => runAction(onSkip)} disabled={busy} className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-gray-500 transition hover:bg-gray-100 hover:text-gray-800 disabled:opacity-50">
            <X size={15} /> Pular
          </button>
        </header>

        <p className="text-sm leading-relaxed text-gray-600">{etapa.instrucao}</p>
        <p className="mt-3 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-medium leading-relaxed text-gray-500">
          A demonstração não consulta nem altera dados funcionais; somente a conclusão do tour é salva.
        </p>
        {error && <p role="alert" className="mt-3 text-sm font-semibold text-rose-700">{error}</p>}

        <footer className="mt-5 flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5" aria-hidden="true">
            {etapas.map((item, index) => (
              <span key={item.titulo} className={`h-1.5 rounded-full ${index === step ? "w-7 bg-gray-900" : "w-1.5 bg-gray-300"}`} />
            ))}
          </span>
          <button
            type="button"
            onClick={() => runAction(onContinue)}
            disabled={!canContinue || busy}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-gray-950 px-5 text-sm font-semibold text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy ? "Salvando..." : step === etapas.length - 1 ? "Concluir" : "Continuar"}
            {step < etapas.length - 1 && <ArrowRight size={16} />}
            {step === etapas.length - 1 && <BookOpen size={16} />}
          </button>
        </footer>
      </section>
    </div>,
    document.body
  );
}
