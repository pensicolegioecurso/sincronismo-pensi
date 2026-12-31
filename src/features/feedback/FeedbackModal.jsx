import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronLeft, Loader2, MessageSquareText, Star, X } from "lucide-react";
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { db } from "../../services/firebase";
import { FEEDBACK_CATEGORIES, FEEDBACK_RATINGS } from "./feedbackConfig";

const TRES_DIAS_MS = 3 * 24 * 60 * 60 * 1000;

function avaliacoesVazias() {
  return Object.fromEntries(FEEDBACK_CATEGORIES.map((category) => [category.id, 0]));
}

function AvaliacaoEstrelas({ categoria, valor, onChange, disabled }) {
  const [valorEmFoco, setValorEmFoco] = useState(0);
  const valorExibido = valorEmFoco || valor;

  return (
    <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
      <span className="text-sm font-semibold text-gray-800">{categoria.label}</span>
      <div className="flex items-center gap-3">
        <div className="relative h-10 w-[200px]" onMouseLeave={() => setValorEmFoco(0)}>
          <div className="absolute inset-0 flex" aria-hidden="true">
            {Array.from({ length: 5 }, (_, index) => (
              <span key={index} className="flex h-10 w-10 items-center justify-center">
                <Star size={30} className="text-gray-300" />
              </span>
            ))}
          </div>
          <div
            className="absolute inset-y-0 left-0 overflow-hidden"
            style={{ width: `${(valorExibido / 5) * 100}%` }}
            aria-hidden="true"
          >
            <div className="flex w-[200px]">
              {Array.from({ length: 5 }, (_, index) => (
                <span key={index} className="flex h-10 w-10 items-center justify-center">
                  <Star size={30} className="fill-amber-400 text-amber-400" />
                </span>
              ))}
            </div>
          </div>
          <div className="absolute inset-0 flex">
            {FEEDBACK_RATINGS.map((rating) => (
              <button
                key={rating}
                type="button"
                aria-label={`${rating.toLocaleString("pt-BR")} de 5 estrelas para ${categoria.label}`}
                title={`${rating.toLocaleString("pt-BR")} de 5`}
                disabled={disabled}
                onMouseEnter={() => setValorEmFoco(rating)}
                onFocus={() => setValorEmFoco(rating)}
                onBlur={() => setValorEmFoco(0)}
                onClick={() => onChange(rating)}
                className="h-10 w-5 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-amber-500 disabled:cursor-not-allowed"
              />
            ))}
          </div>
        </div>
        <span className="w-16 text-right text-xs font-semibold tabular-nums text-gray-600">
          {valor ? `${valor.toLocaleString("pt-BR")} / 5` : "Escolha"}
        </span>
      </div>
    </div>
  );
}

export default function FeedbackModal({ user, activeRole, automatic = false, onClose, onSubmitted }) {
  const [step, setStep] = useState(1);
  const [ratings, setRatings] = useState(avaliacoesVazias);
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user?.uid) return undefined;
    let active = true;
    getDoc(doc(db, "system_feedback", user.uid)).then((snapshot) => {
      if (!active) return;
      const feedback = snapshot.exists() ? snapshot.data() : null;
      setRatings({
        ...avaliacoesVazias(),
        ...(feedback?.ratings || {}),
      });
      setComment(feedback?.comment || "");
      setLoaded(true);
    }).catch((loadError) => {
      console.error("Erro ao carregar avaliação do sistema:", loadError);
      if (active) setError("Não foi possível carregar sua avaliação. Feche e tente abrir novamente.");
    }).finally(() => {
      if (active) setLoading(false);
    });

    return () => { active = false; };
  }, [user?.uid]);

  const todasCategoriasAvaliadas = useMemo(
    () => FEEDBACK_CATEGORIES.every((category) => FEEDBACK_RATINGS.includes(ratings[category.id])),
    [ratings]
  );

  async function adiarConvite() {
    if (!user?.uid || saving) return;
    if (!automatic) {
      onClose?.();
      return;
    }

    setSaving(true);
    setError("");
    try {
      await updateDoc(doc(db, "users", user.uid), {
        feedbackPromptSnoozedUntil: Date.now() + TRES_DIAS_MS,
      });
      onClose?.();
    } catch (saveError) {
      console.error("Erro ao adiar o convite de avaliação:", saveError);
      setError("Não foi possível adiar o convite. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  async function desativarConvites() {
    if (!user?.uid || saving) return;
    setSaving(true);
    setError("");
    try {
      await updateDoc(doc(db, "users", user.uid), {
        feedbackPromptDisabled: true,
        feedbackPromptSnoozedUntil: null,
      });
      onClose?.();
    } catch (saveError) {
      console.error("Erro ao desativar convites de avaliação:", saveError);
      setError("Não foi possível salvar essa preferência. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  async function enviarAvaliacao() {
    if (!user?.uid || !loaded || !todasCategoriasAvaliadas || saving) return;
    setSaving(true);
    setError("");
    const role = String(activeRole || user.cargo || user.cargos?.[0] || "");
    const unit = role === "regional"
      ? user.unidadesComando || []
      : user.unidade || "";

    try {
      await setDoc(doc(db, "system_feedback", user.uid), {
        userName: user.nome || "",
        unit,
        role,
        ratings,
        comment: comment.trim(),
        submittedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setComplete(true);
      onSubmitted?.();
    } catch (saveError) {
      console.error("Erro ao salvar avaliação do sistema:", saveError);
      setError("Não foi possível enviar sua avaliação. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[1100000] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="feedback-modal-title"
        className="flex max-h-[min(92dvh,800px)] w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
      >
        <header className="flex items-start gap-4 border-b border-gray-100 px-5 py-5 sm:px-7">
         
          <div className="min-w-0 flex-1">
            <h2 id="feedback-modal-title" className="text-xl font-bold tracking-tight text-gray-950 sm:text-2xl">
              {complete ? "Obrigado por participar!" : step === 1 ? "Como está sua experiência?" : "Quer contar mais?"}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Fechar avaliação"
            disabled={saving}
            onClick={adiarConvite}
            className="rounded-full p-2 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700 disabled:opacity-50"
          >
            <X size={19} />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-7 sm:py-6">
          {loading ? (
            <div className="flex min-h-48 items-center justify-center gap-2 text-sm font-medium text-gray-500">
              <Loader2 size={18} className="animate-spin" /> Carregando sua avaliação...
            </div>
          ) : complete ? (
            <div className="flex min-h-64 flex-col items-center justify-center text-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                <Check size={30} />
              </span>
              <h3 className="mt-5 text-2xl font-bold text-gray-950">Agradecemos pela avaliação!</h3>
              <p className="mt-2 max-w-md text-sm leading-6 text-gray-500">
                Sua opinião é muito importante para melhorar o Sincronismo.
              </p>
            </div>
          ) : step === 1 ? (
            <>
              <p className="mb-5 text-sm leading-6 text-gray-600">
                Sua avaliação é muito importante para melhorar o Sincronismo. Dê uma nota de 0,5 a 5 estrelas para cada categoria.
              </p>
              <div className="divide-y divide-gray-100 rounded-2xl border border-gray-100 px-4 sm:px-5">
                {FEEDBACK_CATEGORIES.map((category) => (
                  <div key={category.id} className="py-3.5">
                    <AvaliacaoEstrelas
                      categoria={category}
                      valor={ratings[category.id]}
                      onChange={(value) => setRatings((current) => ({ ...current, [category.id]: value }))}
                      disabled={saving || !loaded}
                    />
                  </div>
                ))}
              </div>
              {!todasCategoriasAvaliadas && (
                <p className="mt-3 text-xs text-gray-500">Selecione uma nota em cada categoria para continuar.</p>
              )}
            </>
          ) : (
            <div>
              <p className="mb-4 text-sm leading-6 text-gray-600">
                Se quiser, conte o que está funcionando bem ou o que poderíamos melhorar.
              </p>
              <label htmlFor="feedback-comment" className="mb-2 block text-sm font-semibold text-gray-800">
                Comentário <span className="font-normal text-gray-400">(opcional)</span>
              </label>
              <textarea
                id="feedback-comment"
                value={comment}
                onChange={(event) => setComment(event.target.value.slice(0, 2000))}
                maxLength={2000}
                rows={7}
                placeholder="Escreva sua sugestão..."
                className="w-full resize-y rounded-2xl border border-gray-200 bg-white p-4 text-sm leading-6 text-gray-800 outline-none transition placeholder:text-gray-400 focus:border-amber-400 focus:ring-4 focus:ring-amber-50"
              />
              <p className="mt-1 text-right text-xs text-gray-400">{comment.length}/2000</p>
            </div>
          )}

          {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{error}</p>}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 px-5 py-4 sm:px-7">
          {complete ? (
            <span />
          ) : (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <button type="button" onClick={adiarConvite} disabled={saving} className="min-h-10 text-sm font-medium text-gray-500 transition hover:text-gray-800 disabled:opacity-50">
                {automatic ? "Agora não" : "Fechar"}
              </button>
              {automatic && (
                <button type="button" onClick={desativarConvites} disabled={saving} className="min-h-10 text-xs font-medium text-gray-400 underline decoration-gray-300 underline-offset-2 transition hover:text-gray-700 disabled:opacity-50">
                  Não exibir novamente
                </button>
              )}
            </div>
          )}
          <div className="ml-auto flex items-center gap-2">
            {step === 2 && !complete && (
              <button type="button" onClick={() => setStep(1)} disabled={saving} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-gray-200 px-4 text-sm font-semibold text-gray-600 transition hover:bg-gray-50 disabled:opacity-50">
                <ChevronLeft size={16} /> Voltar
              </button>
            )}
            {!complete && (step === 1 ? (
              <button
                type="button"
                onClick={() => { setError(""); setStep(2); }}
                disabled={!loaded || !todasCategoriasAvaliadas || saving}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-gray-950 px-5 text-sm font-semibold text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Continuar <MessageSquareText size={16} />
              </button>
            ) : (
              <button
                type="button"
                onClick={enviarAvaliacao}
                disabled={!loaded || saving}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-gray-950 px-5 text-sm font-semibold text-white transition hover:bg-gray-800 disabled:cursor-wait disabled:opacity-50"
              >
                {saving && <Loader2 size={16} className="animate-spin" />}
                {saving ? "Enviando..." : "Enviar avaliação"}
              </button>
            ))}
            {complete && (
              <button type="button" onClick={onClose} className="min-h-11 rounded-full bg-gray-950 px-5 text-sm font-semibold text-white transition hover:bg-gray-800">
                Fechar
              </button>
            )}
          </div>
        </footer>
      </section>
    </div>,
    document.body
  );
}
