import { useState, useEffect, useCallback, useRef } from "react";
import { Lock, LogOut } from "lucide-react";

import { useAuth } from "./hooks/useAuth";
import AuthCard from "./components/auth/AuthCard";

import Home from "./pages/Home";
import CalendarPage from "./pages/Calendar";
import Reports from "./pages/Reports";
import Header from "./components/home/Header";
import ProfileModal from "./components/ProfileModal";
import DashboardPage from "./pages/DashboardPage";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Redefine from "./pages/Redefine";
import PrimeiroAcesso from "./pages/PrimeiroAcesso";
import SeletorCargo from "./components/SeletorCargo";
import VincularCPF from "./pages/VincularCPF";

import {
  parseTurmasPorUnidade,
  chaveTurma,
} from "./utils/turmas";

const CARGOS_VALIDOS = [
  "admin",
  "diretor",
  "direcao",
  "coordenador",
  "nucleo",
  "regional",
  "professor",
];

const CARGOS_DIRECAO = [
  "diretor",
  "direcao",
  "coordenador",
];

const CARGOS_ADMIN = ["admin"];
const CARGOS_REGIONAL = ["regional"];
const CARGOS_NUCLEO = ["nucleo"];
const CARGOS_PROF = ["professor"];

const TELAS_COM_MODAL = [
  "home",
  "login",
  "register",
  "redefine",
  "auth",
  "auth-callback",
];

function telaDoCargo(cargo) {
  if (CARGOS_ADMIN.includes(cargo)) return "admin";
  if (CARGOS_REGIONAL.includes(cargo)) return "admin";
  if (CARGOS_NUCLEO.includes(cargo)) return "admin";
  if (CARGOS_DIRECAO.includes(cargo)) return "direcao";

  return "professor";
}

function professorTemTurmaAtiva(user) {
  if (!user) return false;

  const mapa = parseTurmasPorUnidade(user.turmas || "");

  const inativasU = new Set(user.unidadesInativas || []);
  const inativasT = new Set(user.turmasInativas || []);

  return Object.entries(mapa).some(([uni, turmas]) => {
    if (inativasU.has(uni)) return false;

    return turmas.some(
      (t) => !inativasT.has(chaveTurma(uni, t))
    );
  });
}

export default function App() {
  const {
    user,
    loading,
    logout,
    perfilIncompleto,
    primeiroAcessoPendente,
  } = useAuth();

  const [screen, setScreen] = useState(() => {
    const path = window.location.pathname.replace(/^\/+|\/+$/g, "");
    return path || "home";
  });

  const [profileOpen, setProfileOpen] = useState(false);

  const [calendarContext, setCalendarContext] = useState({
    disciplinaKey: null,
    ano: "2026",
    unidade: null,
    turma: null,
    perfil: null,
  });

  const [perfilAtivo, setPerfilAtivoState] = useState(null);

  const uidAtualRef = useRef(null);

  const setPerfilAtivo = useCallback(
    (cargo) => setPerfilAtivoState(cargo),
    []
  );

  const navigate = useCallback(
    (target, key, ano, unidade, turma, perfil) => {
      if (target === "calendar") {
        setCalendarContext({
          disciplinaKey: key,
          ano: ano || "2026",
          unidade: unidade || null,
          turma: turma || null,
          perfil: perfil || null,
        });
      }

      const path = target === "home" ? "/" : `/${target}`;

      window.history.pushState({}, "", path);
      setScreen(target);
    },
    []
  );

  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname.replace(/^\/+|\/+$/g, "");
      setScreen(path || "home");
    };

    window.addEventListener("popstate", handlePopState);

    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, []);

  useEffect(() => {
    const uid = user?.uid || null;

    if (uidAtualRef.current !== uid) {
      uidAtualRef.current = uid;
      setPerfilAtivoState(null);
    }
  }, [user?.uid]);

  const cargosValidos = [...new Set([
    ...(Array.isArray(user?.cargos) ? user.cargos : []),
    user?.cargo,
  ].filter(Boolean).map((c) => String(c).toLowerCase()))].filter((c) =>
    CARGOS_VALIDOS.includes(c)
  );

  const temMultiplosCargos = cargosValidos.length > 1;

  const precisaEscolherCargo =
    !!user && !perfilAtivo && temMultiplosCargos;

  const ehSomenteProfessor =
    cargosValidos.length === 1 &&
    cargosValidos[0] === "professor";

  const professorBloqueado =
    !!user &&
    ehSomenteProfessor &&
    !professorTemTurmaAtiva(user);

  const isGestorAdmin = () =>
    ["admin", "regional", "nucleo"].includes(perfilAtivo);

  const isDirecao = () =>
    CARGOS_DIRECAO.includes(perfilAtivo);

  const isProfessor = () =>
    CARGOS_PROF.includes(perfilAtivo);

  // PERFIL INCOMPLETO
  useEffect(() => {
    if (
      loading ||
      !user ||
      !perfilIncompleto ||
      primeiroAcessoPendente
    ) {
      return;
    }

    if (precisaEscolherCargo) return;
    if (professorBloqueado) return;

    if (
      ["professor", "admin", "direcao", "calendar", "reports"].includes(
        screen
      )
    ) {
      navigate("register");
    }
  }, [
    loading,
    user,
    perfilIncompleto,
    primeiroAcessoPendente,
    screen,
    precisaEscolherCargo,
    professorBloqueado,
    navigate,
  ]);

  // REDIRECIONAMENTO POR CARGO
  useEffect(() => {
    if (
      loading ||
      !user ||
      perfilIncompleto ||
      primeiroAcessoPendente
    ) {
      return;
    }

    if (precisaEscolherCargo) return;
    if (professorBloqueado) return;

    if (!perfilAtivo && cargosValidos.length === 1) {
      setPerfilAtivo(cargosValidos[0]);
      return;
    }

    if (!perfilAtivo) return;
    if (!TELAS_COM_MODAL.includes(screen)) return;

    navigate(telaDoCargo(perfilAtivo));
  }, [
    loading,
    user,
    perfilIncompleto,
    primeiroAcessoPendente,
    screen,
    perfilAtivo,
    cargosValidos.length,
    precisaEscolherCargo,
    professorBloqueado,
    navigate,
    setPerfilAtivo,
  ]);

  useEffect(() => {
    if (loading || user) return;
    if (["professor", "admin", "direcao"].includes(screen)) {
      navigate("home");
    }
  }, [loading, user, screen, navigate]);

  const handleSelecionarPerfil = (cargo) => {
    setPerfilAtivo(cargo);
    navigate(telaDoCargo(cargo));
  };

  const showHeader = ![
    "login",
    "register",
    "redefine",
    "professor",
    "admin",
    "direcao",
    "calendar",
    "auth",
    "auth-callback",
  ].includes(screen);

  const aguardandoRedirecionamento =
    !!user &&
    !perfilIncompleto &&
    !primeiroAcessoPendente &&
    !professorBloqueado &&
    !precisaEscolherCargo &&
    cargosValidos.length > 0 &&
    TELAS_COM_MODAL.includes(screen);

  // LOADING
  if (loading || aguardandoRedirecionamento) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f8f9fa]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-[3px] border-black border-t-pensi-yellow rounded-full animate-spin" />

          <span className="text-[12px] font-medium text-gray-500">
            Carregando...
          </span>
        </div>
      </div>
    );
  }

  // PRIMEIRO ACESSO
  if (primeiroAcessoPendente) {
    return <PrimeiroAcesso />;
  }

  // CONTA PÚBLICA SEM CPF VINCULADO
  if (
    user &&
    !perfilIncompleto &&
    user.origem === "cadastro-proprio" &&
    user.cpfVinculado !== true
  ) {
    return <VincularCPF />;
  }

  // PROFESSOR SEM TURMAS ATIVAS
  if (professorBloqueado) {
    const sairDaConta = async () => {
      await logout();
      navigate("login");
    };

    return (
      <main className="relative isolate min-h-screen flex items-center justify-center bg-[#F1F2F4] px-4 sm:px-6 py-12">
        <AuthCard maxWidth="max-w-[540px]">
          <div className="flex flex-col items-center text-center mt-4">
            <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 border border-red-100 text-red-600">
              <Lock className="w-7 h-7" strokeWidth={2.5} />
            </div>

            <div className="flex flex-col items-center mb-5">
              <div className="transform -rotate-2">
                <h1 className="text-[36px] sm:text-[42px] font-black tracking-[-0.04em] leading-[0.95] text-[#111111] uppercase">
                  Acesso
                </h1>
              </div>
              <h1 className="text-[36px] sm:text-[42px] font-black tracking-[-0.04em] leading-[0.95] uppercase transform rotate-2 mt-2">
                <span className="bg-pensi-yellow px-3 py-1 inline-block text-[#111111]">
                  desativado.
                </span>
              </h1>
            </div>

            <p className="text-[14px] sm:text-[15px] font-medium leading-relaxed text-gray-500 max-w-[380px]">
              Sua conta de professor está sem unidades ou turmas ativas
              no momento. Entre em contato com a coordenação para
              reativar seu acesso.
            </p>

            <button
              type="button"
              onClick={sairDaConta}
              className="w-full mt-8 flex items-center justify-center gap-2 bg-[#111111] text-white rounded-2xl px-5 py-4 text-[14px] font-bold hover:bg-black transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" strokeWidth={2.5} />
              Sair
            </button>
          </div>
        </AuthCard>
      </main>
    );
  }

  const handleNavigate = (card) => {
    if (!card) return;

    onNavigate(
      "calendar",
      card.key,
      card.ano || "2026",
      card.unidade,
      card.turma
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#f8f9fa]">
      {precisaEscolherCargo && (
        <SeletorCargo
          cargos={cargosValidos}
          onSelect={handleSelecionarPerfil}
        />
      )}

      {showHeader && (
        <Header
          onReports={() => navigate("reports")}
          onAdmin={() => navigate("admin")}
          onProfile={() => setProfileOpen(true)}
        />
      )}

      <main className="flex-1">
        {screen === "home" && (
          <Home
            onLogin={() => navigate("login")}
            onRegister={() => navigate("register")}
          />
        )}

        {screen === "professor" && isProfessor() && (
          <DashboardPage
            onNavigate={navigate}
            perfilAtivo={perfilAtivo}
          />
        )}

        {screen === "login" && (
          <Login onNavigate={navigate} />
        )}

        {screen === "register" && (
          <Register onNavigate={navigate} />
        )}

        {screen === "redefine" && (
          <Redefine onNavigate={navigate} />
        )}

        {screen === "calendar" && (
          <CalendarPage
            disciplinaKey={calendarContext.disciplinaKey}
            ano={calendarContext.ano}
            unidadePreSelecionada={calendarContext.unidade}
            turmaPreSelecionada={calendarContext.turma}
            perfilAtivo={calendarContext.perfil}
            onBack={() => navigate(user ? telaDoCargo(perfilAtivo || user.cargo || user.cargos?.[0]) : "home")}
          />
        )}

        {screen === "reports" && (
          <Reports onBack={() => navigate("home")} />
        )}

        {screen === "admin" && isGestorAdmin() && (
          <DashboardPage
            onNavigate={navigate}
            perfilAtivo={perfilAtivo}
          />
        )}

        {screen === "direcao" && isDirecao() && (
          <DashboardPage
            onNavigate={navigate}
            perfilAtivo={perfilAtivo}
          />
        )}

        {screen === "admin" && !isGestorAdmin() && (
          <AcessoNegado onVoltar={() => navigate("home")} />
        )}

        {screen === "direcao" && !isDirecao() && (
          <AcessoNegado onVoltar={() => navigate("home")} />
        )}

        {screen === "professor" && !isProfessor() && (
          <AcessoNegado onVoltar={() => navigate("home")} />
        )}
      </main>

      <ProfileModal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
      />
    </div>
  );
}
function AcessoNegado({ onVoltar }) {
  const fitas = [
    { id: 1, d: "M-200 100 L1400 300", cor: "#111111", texto: "#F5B800" },
    { id: 2, d: "M-200 700 L1400 -100", cor: "#F5B800", texto: "#111111" },
    { id: 3, d: "M100 -200 L500 1100", cor: "#111111", texto: "#F5B800" },
    { id: 4, d: "M1100 -200 L700 1100", cor: "#F5B800", texto: "#111111" },
    { id: 5, d: "M-200 950 L1400 450", cor: "#111111", texto: "#F5B800" },
    { id: 6, d: "M-200 400 L1400 850", cor: "#F5B800", texto: "#111111" },
  ];

  return (
    <div className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-[#F8F7F2]">

      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
        viewBox="0 0 1200 900"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          {fitas.map(({ id, d }) => (
            <path key={id} id={`access-ribbon-${id}`} d={d} />
          ))}
        </defs>

        {fitas.map(({ id, cor, texto }) => (
          <g key={id}>
            {/* Fita */}
            <use
              href={`#access-ribbon-${id}`}
              fill="none"
              stroke={cor}
              strokeWidth="34"
              opacity="0.95"
            />

            {/* Texto repetido */}
            <text
              fill={texto}
              fontSize="13"
              fontWeight="900"
              letterSpacing="2.5"
            >
              <textPath
                href={`#access-ribbon-${id}`}
                startOffset="0%"
              >
                {Array(8)
                  .fill("ACESSO NEGADO  ✳  ACESSO NEGADO  ✳  ")
                  .join("")}
              </textPath>
            </text>
          </g>
        ))}
      </svg>

      <div role="alert" className="relative z-10">
        <span className="sr-only">Acesso negado</span>

        <button
          type="button"
          onClick={onVoltar}
          className="rounded-lg border-2 border-black bg-[#F5B800] px-9 py-3.5 text-sm font-black text-black shadow-[5px_5px_0px_#111] transition-all duration-150 hover:translate-x-[3px] hover:translate-y-[3px] hover:shadow-[2px_2px_0px_#111] active:translate-x-[5px] active:translate-y-[5px] active:shadow-none"
        >
          ← Voltar
        </button>
      </div>
    </div>
  );
}
