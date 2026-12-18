import Hero from "../components/home/Hero";
import HowItWorks from "../components/home/HowItWorks";
import FeaturesShowcase from "../components/home/FeaturesShowcase";
import AppDownload from "../components/home/AppDownload";
import FAQ from "../components/home/FAQ";
import Footer from "../components/home/Footer";
import ScrollToTop from "../components/ScrollToTop";
import Reveal from "../utils/Reveal";
import TurnstileChallenge from "../components/auth/TurnstileChallenge";
import BottomSheetHandle from "../components/dashboard/BottomSheetHandle";
import { useEffect, useState } from "react";
import { X } from "lucide-react";

export default function Home({ onLogin, onGoogleLogin, onRegister, heroImageLinks }) {
  const [showBelowHero, setShowBelowHero] = useState(() => window.scrollY > 8);
  const [googleVerificationOpen, setGoogleVerificationOpen] = useState(false);
  const [googleVerificationError, setGoogleVerificationError] = useState("");
  const [googleVerificationLoading, setGoogleVerificationLoading] = useState(false);
  const [googleVerificationResetKey, setGoogleVerificationResetKey] = useState(0);
  const [pendingGoogle, setPendingGoogle] = useState(null);

  useEffect(() => {
    const handleScroll = () => {
      setShowBelowHero(window.scrollY > 8);
    };

    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const openGoogleVerification = async () => {
    setGoogleVerificationError("");
    setGoogleVerificationLoading(true);
    const result = await onGoogleLogin();
    setGoogleVerificationLoading(false);
    if (!result?.ok || !result.pendingGoogle) {
      setGoogleVerificationError(result?.message || "Não foi possível abrir o Google.");
      setGoogleVerificationOpen(true);
      return;
    }
    setPendingGoogle(result.pendingGoogle);
    setGoogleVerificationOpen(true);
  };

  const closeGoogleVerification = () => {
    if (googleVerificationLoading) return;
    setGoogleVerificationOpen(false);
    setGoogleVerificationError("");
  };

  const handleGoogleVerified = async (token) => {
    if (!token) return;
    setGoogleVerificationLoading(true);
    setGoogleVerificationError("");
    const result = await onGoogleLogin(token, pendingGoogle);
    if (!result?.ok) {
      setGoogleVerificationError(result?.message || "Não foi possível entrar com o Google.");
      setGoogleVerificationResetKey((key) => key + 1);
      setGoogleVerificationLoading(false);
      return;
    }
    setGoogleVerificationOpen(false);
    setGoogleVerificationLoading(false);
    setPendingGoogle(null);
  };

  return (
    <div className="min-h-screen bg-[#F9FAFB] text-[#111] font-sans selection:bg-[#F5C542] selection:text-black overflow-x-hidden">
      <Hero
        onLogin={onLogin}
        onGoogleLogin={openGoogleVerification}
        onRegister={onRegister}
        imageLinks={heroImageLinks}
      />

      <div
        aria-hidden={!showBelowHero}
        className={`transition-opacity duration-300 ${
          showBelowHero
            ? "visible opacity-100"
            : "invisible opacity-0 pointer-events-none"
        }`}
      >
        <Reveal delay={100}>
          <HowItWorks />
        </Reveal>

        <Reveal delay={100}>
          <AppDownload />
        </Reveal>

        <Reveal delay={100}>
          <FAQ onLogin={onLogin} />
        </Reveal>

        <Reveal>
          <Footer onLogin={onLogin} onRegister={onRegister} />
        </Reveal>
      </div>

      <ScrollToTop />

      {googleVerificationOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="google-verification-title"
          className="fixed inset-0 z-[100] flex items-end justify-center bg-black/40 backdrop-blur-sm"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeGoogleVerification();
          }}
        >
          <div className="w-full max-w-xl rounded-t-[28px] bg-white px-6 pb-[max(32px,env(safe-area-inset-bottom))] shadow-2xl sm:px-8">
            <BottomSheetHandle onClose={closeGoogleVerification} />
            <div className="mb-5 flex items-start justify-between gap-4 pt-2">
              <div>
                <h2 id="google-verification-title" className="text-xl font-bold text-[#111]">
                  Confirme que você é humano
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-gray-500">
                  Complete a verificação antes de continuar para o Google.
                </p>
              </div>
              <button
                type="button"
                onClick={closeGoogleVerification}
                disabled={googleVerificationLoading}
                aria-label="Fechar verificação"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-600 hover:bg-gray-200 disabled:opacity-50"
              >
                <X size={18} />
              </button>
            </div>

            {googleVerificationError && (
              <p role="alert" className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
                {googleVerificationError}
              </p>
            )}

            {googleVerificationLoading ? (
              <div className="flex min-h-[65px] items-center justify-center">
                <span className="h-6 w-6 animate-spin rounded-full border-2 border-gray-300 border-t-[#111]" />
              </div>
            ) : pendingGoogle ? (
              <TurnstileChallenge
                onToken={handleGoogleVerified}
                resetKey={googleVerificationResetKey}
              />
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}