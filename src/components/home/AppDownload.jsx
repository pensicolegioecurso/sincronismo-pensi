import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Bot,
  Download,
  Filter,
  LayoutDashboard,
  Laptop,
  MessageSquare,
  Plus,
  Smartphone,
  Users,
  X,
} from "lucide-react";

function AppleBrandIcon({ size = 20 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M16.365 1.43c0 1.14-.416 2.213-1.11 3.03-.78.92-2.05 1.63-3.23 1.55-.15-1.1.44-2.28 1.14-3.07.78-.9 2.14-1.56 3.2-1.51zM20.7 16.67c-.59 1.34-.87 1.94-1.63 3.13-1.06 1.6-2.56 3.6-4.42 3.62-1.65.02-2.07-1.07-4.3-1.06-2.23.01-2.7 1.08-4.35 1.06-1.86-.02-3.28-1.83-4.34-3.43-2.97-4.48-3.28-9.73-1.45-12.52 1.3-1.99 3.36-3.15 5.3-3.15 1.97 0 3.21 1.08 4.84 1.08 1.58 0 2.54-1.08 4.82-1.08 1.72 0 3.55.94 4.86 2.56-4.27 2.34-3.58 8.44.67 9.79z" />
    </svg>
  );
}

const NAVEGADORES_POR_DISPOSITIVO = {
  android: [
    { value: "chrome", label: "Google Chrome" },
    { value: "samsung", label: "Samsung Internet" },
    { value: "edge", label: "Microsoft Edge" },
    { value: "firefox", label: "Firefox" },
    { value: "other", label: "Outro navegador" },
  ],
  iphone: [
    { value: "safari", label: "Safari" },
    { value: "chrome", label: "Google Chrome" },
    { value: "edge", label: "Microsoft Edge" },
    { value: "firefox", label: "Firefox" },
    { value: "other", label: "Outro navegador" },
  ],
  computer: [
    { value: "chrome", label: "Google Chrome" },
    { value: "operagx", label: "Opera GX" },
    { value: "edge", label: "Microsoft Edge" },
    { value: "safari", label: "Safari (Mac)" },
    { value: "firefox", label: "Firefox" },
    { value: "other", label: "Outro navegador" },
  ],
};

const DISPOSITIVOS = [
  { value: "android", label: "Android", Icon: Bot },
  { value: "iphone", label: "iPhone / iPad", Icon: AppleBrandIcon },
  { value: "computer", label: "Computador", Icon: Laptop },
];

function detectarAmbienteInstalacao() {
  const userAgent = window.navigator.userAgent;
  const isIOS = /iPhone|iPad|iPod/i.test(userAgent)
    || (window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1);

  if (isIOS) {
    const navegador = /CriOS/i.test(userAgent) ? "chrome"
      : /EdgiOS/i.test(userAgent) ? "edge"
        : /FxiOS/i.test(userAgent) ? "firefox"
          : "safari";
    return { dispositivo: "iphone", navegador };
  }
  if (/Android/i.test(userAgent)) {
    const navegador = /SamsungBrowser/i.test(userAgent) ? "samsung"
      : /EdgA\//i.test(userAgent) ? "edge"
        : /Firefox/i.test(userAgent) ? "firefox"
          : "chrome";
    return { dispositivo: "android", navegador };
  }
  if (/Edg\//i.test(userAgent)) return { dispositivo: "computer", navegador: "edge" };
  if (/Firefox\//i.test(userAgent)) return { dispositivo: "computer", navegador: "firefox" };
  if (/OPR\//i.test(userAgent)) return { dispositivo: "computer", navegador: "operagx" };
  if (/Macintosh|Mac OS X/i.test(userAgent) && /Safari/i.test(userAgent) && !/(Chrome|Chromium|Edg|OPR)/i.test(userAgent)) {
    return { dispositivo: "computer", navegador: "safari" };
  }
  if (/Chrome\//i.test(userAgent)) return { dispositivo: "computer", navegador: "chrome" };
  return { dispositivo: "computer", navegador: "other" };
}

export default function AppDownload() {
  const [installPrompt, setInstallPrompt] = useState(null);
  const [mostrarAjudaInstalacao, setMostrarAjudaInstalacao] = useState(false);
  const [ambienteAtual] = useState(detectarAmbienteInstalacao);
  const [ambiente, setAmbiente] = useState(ambienteAtual);
  const { dispositivo, navegador } = ambiente;
  const [arrastoPainel, setArrastoPainel] = useState(0);
  const inicioArrastoRef = useRef(null);
  const distanciaArrastoRef = useRef(0);
  const opcoesNavegador = NAVEGADORES_POR_DISPOSITIVO[dispositivo];
  const guiaInstalacao = dispositivo === "iphone"
    ? navegador === "safari" ? "iphoneSafari" : "iphoneOther"
    : dispositivo === "android"
      ? `android${navegador[0].toUpperCase()}${navegador.slice(1)}`
      : navegador === "safari" ? "macSafari"
        : navegador === "other" ? "desktopOther"
          : `desktop${navegador[0].toUpperCase()}${navegador.slice(1)}`;
  const [isInstalled, setIsInstalled] = useState(() =>
    window.matchMedia("(display-mode: standalone)").matches
      || window.navigator.standalone === true
  );

  useEffect(() => {
    if (!mostrarAjudaInstalacao) return undefined;
    const body = document.body;
    const overflowAnterior = body.style.overflow;
    body.style.overflow = "hidden";

    return () => {
      body.style.overflow = overflowAnterior;
    };
  }, [mostrarAjudaInstalacao]);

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

  const handleInstall = () => {
    if (isInstalled) return;
    setMostrarAjudaInstalacao(true);
  };

  const handleNativeInstall = async () => {
    if (!installPrompt) return;
    const prompt = installPrompt;
    setInstallPrompt(null);
    try {
      await prompt.prompt();
      await prompt.userChoice;
    } catch (error) {
      console.error("Não foi possível abrir a instalação do aplicativo:", error);
    }
  };

  const iniciarArrastoPainel = (event) => {
    inicioArrastoRef.current = event.clientY;
    distanciaArrastoRef.current = 0;
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moverPainel = (event) => {
    if (inicioArrastoRef.current === null) return;
    const distancia = Math.max(0, event.clientY - inicioArrastoRef.current);
    distanciaArrastoRef.current = distancia;
    setArrastoPainel(distancia);
  };
  const finalizarArrastoPainel = () => {
    const deveFechar = distanciaArrastoRef.current > 100;
    inicioArrastoRef.current = null;
    distanciaArrastoRef.current = 0;
    setArrastoPainel(0);
    if (deveFechar) setMostrarAjudaInstalacao(false);
  };
  const cancelarArrastoPainel = () => {
    inicioArrastoRef.current = null;
    distanciaArrastoRef.current = 0;
    setArrastoPainel(0);
  };

  const instrucoesInstalacao = {
    iphoneSafari: [
      "Abra este endereço no Safari. Se estiver em outro navegador, copie o endereço e cole no Safari.",
      "Toque em Compartilhar (ícone de quadrado com seta para cima).",
      "Role as opções e toque em Adicionar à Tela de Início. Se não aparecer, toque em Mais.",
      "Ative Abrir como App da Web, se essa opção aparecer, e toque em Adicionar.",
      "Abra o Sincronismo pelo novo ícone na tela inicial.",
    ],
    iphoneOther: [
      "No iPhone ou iPad, a instalação deve ser feita pelo Safari.",
      "Copie este endereço e abra o Safari; cole o endereço na barra de navegação.",
      "Toque em Compartilhar > Adicionar à Tela de Início.",
      "Ative Abrir como App da Web, se aparecer, e toque em Adicionar.",
    ],
    androidChrome: [
      "Abra esta página no Google Chrome.",
      "Toque no menu ⋮ no canto superior direito.",
      "Toque em Instalar app e confirme. Não escolha Criar atalho.",
    ],
    androidSamsung: [
      "Abra esta página no Samsung Internet.",
      "Toque no menu (☰), na barra inferior.",
      "Escolha Adicionar página a > Tela inicial e confirme a instalação.",
      "Se aparecer somente Criar atalho, use o Google Chrome para instalar como app.",
    ],
    androidEdge: [
      "Abra esta página no Microsoft Edge.",
      "Toque no menu ⋮.",
      "Escolha Adicionar ao telefone ou Instalar e confirme.",
      "Se nenhuma opção de instalação aparecer, use o Google Chrome.",
    ],
    androidFirefox: [
      "Abra esta página no Firefox e toque no menu ⋮.",
      "Se aparecer Instalar app, escolha essa opção e confirme.",
      "Se aparecer somente Adicionar à tela inicial ou Criar atalho, não selecione; use o Google Chrome para instalar como app.",
    ],
    androidOther: [
      "Abra esta página no navegador escolhido e procure Instalar app no menu.",
      "Confirme a instalação se a opção estiver disponível.",
      "Se aparecer somente Criar atalho, use o Google Chrome para instalar como app.",
    ],
    desktopChrome: [
      "Abra esta página no Google Chrome.",
      "Clique no ícone de instalação na barra de endereço. Se não aparecer, abra o menu ⋮.",
      "Escolha Transmitir, salvar e compartilhar > Instalar página como app.",
      "Clique em Instalar.",
    ],
    desktopOperagx: [
      "Abra esta página no Opera GX.",
      "Clique no ícone de instalação ao lado do endereço. Se não aparecer, abra o menu do Opera GX.",
      "Escolha Instalar página como aplicativo e confirme.",
      "Se a opção não estiver disponível, use o Google Chrome para instalar o app.",
    ],
    desktopEdge: [
      "Abra esta página no Microsoft Edge.",
      "Clique no ícone de aplicativos na barra de endereço ou abra o menu ⋮.",
      "Escolha Aplicativos > Instalar este site como um aplicativo.",
      "Clique em Instalar.",
    ],
    macSafari: [
      "Abra esta página no Safari em um Mac com macOS Sonoma 14 ou mais recente.",
      "Na barra superior, clique em Arquivo > Adicionar ao Dock.",
      "Confirme o nome do aplicativo e clique em Adicionar.",
      "Abra o Sincronismo pelo ícone no Dock.",
    ],
    desktopFirefox: [
      "O Firefox para computador não oferece instalação do Sincronismo como aplicativo.",
      "Para instalar, abra este endereço no Google Chrome, Opera GX ou Microsoft Edge e siga os passos correspondentes.",
      "Você também pode salvar esta página nos favoritos do Firefox.",
    ],
    desktopOther: [
      "Abra esta página no navegador escolhido e procure Instalar app no menu.",
      "Confirme a instalação se a opção estiver disponível.",
      "Se não houver opção de instalação, use o Google Chrome, Opera GX ou Microsoft Edge.",
    ],
  }[guiaInstalacao];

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
              disabled={isInstalled}
              className="flex items-center gap-2 rounded-xl bg-[#111] px-7 py-3.5 text-sm font-medium text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Download size={18} strokeWidth={1.8} />
              {isInstalled ? "Aplicativo instalado" : "Instalar aplicativo"}
            </button>

            <p className="max-w-[290px] text-xs leading-relaxed text-gray-500">
              Escolha seu dispositivo e navegador para ver o passo a passo de instalação.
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
      {mostrarAjudaInstalacao && typeof document !== "undefined" && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-help-title"
          className="fixed inset-0 z-[100] flex items-end justify-center overscroll-contain bg-transparent p-0 backdrop-blur-[2px]"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setMostrarAjudaInstalacao(false);
          }}
        >
          <section
            style={{
              transform: `translateY(${arrastoPainel}px)`,
              transition: arrastoPainel ? "none" : "transform 220ms ease-out",
            }}
            className="bottom-sheet-panel max-h-[72dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-[28px] bg-white px-6 pb-[max(28px,env(safe-area-inset-bottom))] pt-3 shadow-2xl sm:max-h-[78dvh] sm:p-7"
          >
            <div
              role="button"
              tabIndex={0}
              aria-label="Arraste para baixo para abaixar ou fechar"
              onPointerDown={iniciarArrastoPainel}
              onPointerMove={moverPainel}
              onPointerUp={finalizarArrastoPainel}
              onPointerCancel={cancelarArrastoPainel}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") setMostrarAjudaInstalacao(false);
              }}
              className="mx-auto mb-3 flex h-7 w-full cursor-grab touch-none items-start justify-center active:cursor-grabbing"
            >
              <span className="h-1.5 w-12 rounded-full bg-gray-300" />
            </div>
            <header className="mb-5 flex items-start justify-between gap-4">
              <div>
                <span className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gray-100 text-gray-800">
                  <Smartphone size={20} />
                </span>
                <h2 id="install-help-title" className="text-xl font-bold text-gray-950">Instalar aplicativo</h2>
                <p className="mt-1 text-sm text-gray-500">Escolha seu dispositivo e navegador para ver as instruções.</p>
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

            <div className="mb-4 grid grid-cols-3 gap-2" role="group" aria-label="Escolha o dispositivo">
              {DISPOSITIVOS.map(({ value, label, Icon }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={dispositivo === value}
                  onClick={() => setAmbiente({
                    dispositivo: value,
                    navegador: value === "iphone" ? "safari" : "chrome",
                  })}
                  className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-xs font-semibold transition ${
                    dispositivo === value
                      ? "border-gray-900 bg-gray-900 text-white"
                      : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                  }`}
                >
                  <Icon size={20} aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>

            <label htmlFor="install-browser" className="mb-1.5 block text-xs font-semibold text-gray-600">Navegador</label>
            <select
              id="install-browser"
              value={navegador}
              onChange={(event) => setAmbiente((atual) => ({ ...atual, navegador: event.target.value }))}
              className="mb-5 h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm font-medium text-gray-800 outline-none focus:border-gray-400 focus:ring-2 focus:ring-gray-100"
            >
              {opcoesNavegador.map((opcao) => <option key={opcao.value} value={opcao.value}>{opcao.label}</option>)}
            </select>

            <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950">
              <p className="font-bold">Instale pelo navegador, não como atalho.</p>
              <p className="mt-1">O app oferece os recursos do site; notificações dependem do suporte do dispositivo e da sua autorização. Não é necessário baixar pelas lojas.</p>
            </div>

            {installPrompt
              && ambiente.dispositivo === ambienteAtual.dispositivo
              && ambiente.navegador === ambienteAtual.navegador && (
              <button
                type="button"
                onClick={handleNativeInstall}
                className="mb-5 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#111] px-4 text-sm font-semibold text-white transition hover:bg-gray-800"
              >
                <Download size={17} /> Instalar como aplicativo
              </button>
            )}

            <ol className="space-y-3 text-sm text-gray-700">
              {instrucoesInstalacao.map((instrucao, index) => (
                <li key={`${guiaInstalacao}-${index}`} className="flex gap-3">
                  <span className="font-bold text-gray-400">{index + 1}.</span>
                  <span>{instrucao}</span>
                </li>
              ))}
            </ol>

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
        </div>,
        document.body
      )}
    </section>
  );
}