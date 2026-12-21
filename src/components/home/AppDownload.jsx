import { useEffect, useState } from "react";
import {
  Download,
  Filter,
  LayoutDashboard,
  MessageSquare,
  MoreVertical,
  Plus,
  Share2,
  Smartphone,
  Users,
  X,
} from "lucide-react";

export default function AppDownload() {
  const [installPrompt, setInstallPrompt] = useState(null);
  const [mostrarAjudaInstalacao, setMostrarAjudaInstalacao] = useState(false);
  const [isInstalled, setIsInstalled] = useState(() =>
    window.matchMedia("(display-mode: standalone)").matches
      || window.navigator.standalone === true
  );
  const isMobile = /Android|iPhone|iPad|iPod/i.test(window.navigator.userAgent)
    || (window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1);
  const isIOS = /iPhone|iPad|iPod/i.test(window.navigator.userAgent)
    || (window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1);

  useEffect(() => {
    const handleBeforeInstallPrompt = (event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    const handleAppInstalled = () => {
      setInstallPrompt(null);
      setIsInstalled(true);
      setMostrarAjudaInstalacao(false);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const handleInstall = async () => {
    if (isInstalled) return;
    if (!installPrompt) {
      if (isMobile) setMostrarAjudaInstalacao(true);
      return;
    }

    setInstallPrompt(null);
    try {
      await installPrompt.prompt();
      const { outcome } = await installPrompt.userChoice;
      if (outcome === "dismissed" && isMobile) setMostrarAjudaInstalacao(true);
    } catch (error) {
      console.error("Não foi possível abrir a instalação do aplicativo:", error);
      if (isMobile) setMostrarAjudaInstalacao(true);
    }
  };

  return (
    <section
      id="app-download"
      className="relative overflow-hidden bg-[#F9FAFB] px-4 py-24 text-[#111] sm:px-6"
    >
      <div className="relative mx-auto grid w-full max-w-[1100px] items-center gap-16 lg:grid-cols-[1fr_0.82fr] lg:gap-24">
        <div className="text-center sm:text-left">
          <h2 className="max-w-[720px] text-[2.2rem] font-bold leading-[1.05] tracking-tight sm:text-[clamp(2.2rem,4.5vw,3.8rem)]">
            Seu <br/> planejamento,
            <br />
            onde você estiver.
          </h2>

          <p className="mt-7 max-w-[520px] text-base leading-relaxed text-gray-500 md:text-lg">
            Acompanhe sua agenda, confira os próximos compromissos e registre
            os checks sem depender de uma mesa.
          </p>

          <div className="mt-10 flex flex-wrap items-center justify-center gap-3 sm:justify-start">
            <button
              type="button"
              onClick={handleInstall}
              disabled={isInstalled || (!isMobile && !installPrompt)}
              className="flex items-center gap-2 rounded-xl bg-[#111] px-7 py-3.5 text-sm font-medium text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Download size={18} strokeWidth={1.8} />
              {isInstalled ? "Aplicativo instalado" : "Instalar aplicativo"}
            </button>

            <p className="max-w-[290px] text-xs leading-relaxed text-gray-500">
              Instale no celular pelo menu do navegador e acesse direto pela tela inicial.
            </p>
          </div>
        </div>

        <div className="relative mx-auto h-[610px] w-full max-w-[390px]">
          <div className="absolute left-1/2 top-1/2 z-10 h-[570px] w-[292px] -translate-x-1/2 -translate-y-1/2 rounded-[52px] border-[10px] border-[#111] bg-[#F9FAFB] shadow-[18px_18px_40px_rgba(17,17,17,0.18)]">
            <div className="absolute left-1/2 top-2 z-10 h-7 w-24 -translate-x-1/2 rounded-full bg-[#111]" />
            <div className="flex h-10 items-end justify-between px-6 pb-1 text-[9px] font-bold text-[#111]">
              <span>9:41</span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-4 rounded-sm border border-[#111]" />
                <span className="h-2 w-2 rounded-full bg-[#111]" />
              </span>
            </div>

            <div className="h-[calc(100%-40px)] overflow-hidden rounded-b-[40px] bg-[#F8F9FA] px-4 pb-20 pt-3">
              <div className="mb-4">
                <p className="text-[22px] font-bold tracking-tight text-[#111]">Visão Geral</p>
                <p className="mt-1 text-[10px] text-gray-500">
                  Visualize o desempenho das suas unidades.
                </p>
              </div>

              <div className="mb-4 flex items-center gap-2">
                <div className="flex h-8 items-center gap-1.5 rounded-lg bg-gray-100 px-3 text-[10px] font-semibold text-gray-700">
                  <Filter size={12} />
                  Filtros
                </div>
                <span className="ml-auto text-[9px] font-semibold text-gray-400">Dezembro 2026</span>
              </div>

              <div className="border-y border-gray-200 py-4">
                <p className="text-[10px] font-semibold text-gray-500">Performance</p>
                <div className="mt-1 flex items-end justify-between">
                  <p className="text-[42px] font-extrabold leading-none tracking-tighter">86%</p>
                  <p className="pb-1 text-[9px] font-medium text-gray-500">Média de conclusão</p>
                </div>
              </div>

              <div className="py-4">
                <p className="text-[10px] font-semibold text-gray-500">Total de registros</p>
                <div className="mt-4 flex items-center gap-5">
                  <div className="relative flex h-[112px] w-[112px] shrink-0 items-center justify-center rounded-full bg-[conic-gradient(#111_0_86%,#EF4444_86%_94%,#F5C542_94%_100%)]">
                    <div className="flex h-[84px] w-[84px] flex-col items-center justify-center rounded-full bg-[#F8F9FA]">
                      <span className="text-xl font-bold">248</span>
                      <span className="text-[8px] text-gray-500">checks</span>
                    </div>
                  </div>
                  <div className="flex-1 space-y-3 text-[9px]">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 text-gray-500"><span className="h-2 w-2 rounded-full bg-[#111]" />Concluídas</span>
                      <strong>214</strong>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 text-gray-500"><span className="h-2 w-2 rounded-full bg-red-500" />Pendentes</span>
                      <strong>20</strong>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 text-gray-500"><span className="h-2 w-2 rounded-full bg-[#F5C542]" />Justificadas</span>
                      <strong>14</strong>
                    </div>
                  </div>
                </div>
              </div>

              <div className="border-t border-gray-200 pt-4">
                <p className="text-[10px] font-semibold text-gray-500">Unidades</p>
                <div className="mt-3 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold">Pensi Centro</p>
                    <p className="mt-1 text-[9px] text-gray-500">92% concluído</p>
                  </div>
                  <span className="text-[10px] font-bold">42 / 46</span>
                </div>
              </div>
            </div>

            <div className="absolute bottom-0 left-0 right-0 flex h-[68px] items-center justify-around rounded-b-[40px] border-t border-gray-200 bg-white px-4">
              <LayoutDashboard size={18} className="text-[#111]" />
              <Users size={18} className="text-gray-400" />
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#111] text-white">
                <Plus size={22} />
              </div>
              <MessageSquare size={18} className="text-gray-400" />
              <div className="h-2 w-2 rounded-full bg-gray-300" />
            </div>
          </div>

        </div>
      </div>
      {mostrarAjudaInstalacao && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-help-title"
          className="fixed inset-0 z-[100] flex items-end justify-center bg-black/45 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setMostrarAjudaInstalacao(false);
          }}
        >
          <section className="w-full max-w-lg rounded-t-[28px] bg-white px-6 pb-[max(28px,env(safe-area-inset-bottom))] pt-3 shadow-2xl sm:rounded-3xl sm:p-7">
            <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-gray-300 sm:hidden" />
            <header className="mb-5 flex items-start justify-between gap-4">
              <div>
                <span className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gray-100 text-gray-800">
                  <Smartphone size={20} />
                </span>
                <h2 id="install-help-title" className="text-xl font-bold text-gray-950">Instalar aplicativo</h2>
                <p className="mt-1 text-sm text-gray-500">Adicione o Sincronismo à tela inicial do celular.</p>
              </div>
              <button
                type="button"
                onClick={() => setMostrarAjudaInstalacao(false)}
                aria-label="Fechar instruções de instalação"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-600 transition hover:bg-gray-200"
              >
                <X size={18} />
              </button>
            </header>

            {isIOS ? (
              <ol className="space-y-3 text-sm text-gray-700">
                <li className="flex gap-3"><span className="font-bold text-gray-400">1.</span><span className="flex items-center gap-2">Toque em Compartilhar <Share2 size={16} className="text-gray-500" /> no navegador.</span></li>
                <li className="flex gap-3"><span className="font-bold text-gray-400">2.</span><span>Escolha <strong>Adicionar à Tela de Início</strong>.</span></li>
                <li className="flex gap-3"><span className="font-bold text-gray-400">3.</span><span>Toque em <strong>Adicionar</strong> para concluir.</span></li>
              </ol>
            ) : (
              <ol className="space-y-3 text-sm text-gray-700">
                <li className="flex gap-3"><span className="font-bold text-gray-400">1.</span><span className="flex items-center gap-2">Abra o menu do navegador <MoreVertical size={17} className="text-gray-500" />.</span></li>
                <li className="flex gap-3"><span className="font-bold text-gray-400">2.</span><span>Toque em <strong>Instalar app</strong> ou <strong>Adicionar à tela inicial</strong>.</span></li>
                <li className="flex gap-3"><span className="font-bold text-gray-400">3.</span><span>Confirme a instalação.</span></li>
              </ol>
            )}

            <p className="mt-5 rounded-xl bg-gray-50 px-4 py-3 text-xs leading-relaxed text-gray-500">
              Se você já instalou e removeu o aplicativo, pode instalá-lo novamente seguindo estes passos.
            </p>
            <button
              type="button"
              onClick={() => setMostrarAjudaInstalacao(false)}
              className="mt-5 w-full rounded-xl bg-[#111] py-3 text-sm font-semibold text-white transition hover:bg-gray-800"
            >
              Entendi
            </button>
          </section>
        </div>
      )}
    </section>
  );
}