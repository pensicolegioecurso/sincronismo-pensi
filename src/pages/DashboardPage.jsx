// Arquivo: src/pages/DashboardPage.jsx
import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useAuth } from "../hooks/useAuth";
import DashboardSidebar from "../components/dashboard/DashboardSidebar";
import MobileBottomNav from "../components/dashboard/MobileBottomNav";
import GlobalFooter from "../components/dashboard/GlobalFooter";
import MaisView from "../components/dashboard/MaisView"; // <-- Importação do novo componente
import MaisProfessorModal from "../components/dashboard/MaisProfessorModal";
import DashboardSettingsModal from "../components/dashboard/DashboardSettingsModal";
import ProfileModal from "../components/ProfileModal";
import AdminOverview from "../components/dashboard/AdminOverview";
import AdminUsers from "../components/dashboard/AdminUsers";
import TurmasAdmin from "../components/dashboard/TurmasAdmin";
import DirecaoCalendario from "../components/dashboard/DirecaoCalendario";
import StartTab from "../components/dashboard/StartTab";
import FeedTab from "../components/dashboard/FeedTab";
import TeacherProfileModal from "../components/dashboard/TeacherProfileModal";
import DirectMessagesModal from "../components/dashboard/DirectMessagesModal";
import AffiliationRequestsControl from "../components/dashboard/AffiliationRequestsControl";
import NotificationsBell from "../components/dashboard/NotificationsBell";
import DashboardReportsView from "../components/dashboard/DashboardReportsView";
import ChatPage from "../features/chat/ChatPage";
import FeedbackModal from "../features/feedback/FeedbackModal";
import FeedbackManagement from "../features/feedback/FeedbackManagement";
import { obterDataConviteFeedback } from "../features/feedback/feedbackConfig";
import { Eye, FileSpreadsheet, FileText, Download, CalendarDays, Users, Building2, ClipboardCheck, ArrowUp } from "lucide-react";
import { arrayUnion, collection, doc, getDoc, onSnapshot, query, updateDoc, where } from "firebase/firestore";
import { db } from "../services/firebase";
import { limparNotificacoesPushDeMensagens } from "../services/pushNotifications";
import { extrairUnidades } from "../utils/unidades";

const DIRECTION_ROLES = ["diretor", "direcao", "coordenador"];
const ADMIN_MANAGER_ROLES = ["admin", "nucleo", "regional"];

function SecaoComVisibilidade({ titulo, visivel, aoAlternar, children }) {
  if (!visivel) {
    return (
      <section className="min-h-[65vh] animate-fade-in">
        <header className="mb-7 flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-gray-200 bg-white px-5 py-4 shadow-sm sm:px-7">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-gray-400">Painel</p>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-gray-900">{titulo}</h1>
          </div>
          <button type="button" onClick={aoAlternar} className="inline-flex items-center gap-2 rounded-full bg-black px-5 py-3 text-sm font-bold text-white transition hover:bg-gray-800" aria-pressed="false">
            <Eye size={17} /> Exibir dados
          </button>
        </header>
        <div className="mx-auto max-w-5xl space-y-5 px-1 animate-pulse" aria-hidden="true">
          <div className="h-40 rounded-[28px] border border-gray-100 bg-white" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((item) => <div key={item} className="h-36 rounded-[26px] border border-gray-100 bg-white" />)}
          </div>
        </div>
        <p className="mt-5 text-center text-xs font-medium text-gray-500">A estrutura está pronta. Os dados só serão consultados quando você os exibir.</p>
      </section>
    );
  }

  return (
    <section>
      <div className="mb-3 flex justify-end">
        <button type="button" onClick={aoAlternar} className="inline-flex items-center gap-2 rounded-full border border-gray-200 bg-white px-4 py-2 text-xs font-bold text-gray-600 shadow-sm transition hover:bg-gray-50" aria-pressed="true" title={`Ocultar ${titulo}`}>
          <Eye size={16} /> Ocultar dados
        </button>
      </div>
      {children}
    </section>
  );
}

export default function DashboardPage({ onNavigate, perfilAtivo, perfisDisponiveis = [], onSwitchProfile }) {
  const { user } = useAuth();
  const isTeacher = perfilAtivo === "professor";

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(true);
  const [viewAtiva, setViewAtiva] = useState("dashboard"); // Controla qual tela principal mostrar
  const [maisInicial, setMaisInicial] = useState(null);
  const [solicitacoesPendentes, setSolicitacoesPendentes] = useState(0);
  const [notificacoesNaoLidas, setNotificacoesNaoLidas] = useState(0);
  const [contagemDirects, setContagemDirects] = useState({ uid: null, count: 0 });
  const directsNaoLidas = contagemDirects.uid === user?.uid ? contagemDirects.count : 0;
  const [notificacaoParaFeed, setNotificacaoParaFeed] = useState(null);
  const [abrirHistoricoSolicitacoes, setAbrirHistoricoSolicitacoes] = useState(false);

  const [activeTab, setActiveTab] = useState(isTeacher ? "inicio" : "dashboard");
  const [teacherProfile, setTeacherProfile] = useState(null);
  const [directOpen, setDirectOpen] = useState(false);
  const [directTarget, setDirectTarget] = useState(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackAutomatic, setFeedbackAutomatic] = useState(false);
  const [reportRequestPending, setReportRequestPending] = useState(false);
  const [dadosRelatorio, setDadosRelatorio] = useState(null);
  const [atalhosInicio, setAtalhosInicio] = useState([]);
  const [atalhosPessoa, setAtalhosPessoa] = useState([]);
  const [atalhosEntidade, setAtalhosEntidade] = useState([]);
  const [secoesVisiveis, setSecoesVisiveis] = useState({});
  const [navbarItens, setNavbarItens] = useState(null);
  const contentScrollRef = useRef(null);
  const feedbackPromptCheckedUid = useRef(null);
  const feedbackSubmittedUid = useRef(null);
  const [feedbackPromptCheck, setFeedbackPromptCheck] = useState(0);
  const scrollContentToTop = useCallback(() => {
    contentScrollRef.current?.scrollTo({ top: 0, behavior: "auto" });
  }, []);

  const atualizarContagemSolicitacoes = useCallback((quantidade) => {
    setSolicitacoesPendentes(quantidade);
  }, []);
  const atualizarContagemNotificacoes = useCallback((quantidade) => {
    setNotificacoesNaoLidas(quantidade);
  }, []);
  const abrirFeedback = () => {
    setFeedbackAutomatic(false);
    setFeedbackOpen(true);
  };
  const fecharFeedback = () => {
    setFeedbackOpen(false);
    setFeedbackAutomatic(false);
  };
  const abrirFeedbacks = () => {
    scrollContentToTop();
    setViewAtiva("feedbacks");
  };

  useEffect(() => {
    if (!user?.uid) return undefined;
    const limparAoAbrir = () => {
      if (document.visibilityState !== "visible") return;
      limparNotificacoesPushDeMensagens().catch((error) => {
        console.error("Erro ao limpar notificações push de mensagens:", error);
      });
    };

    limparAoAbrir();
    document.addEventListener("visibilitychange", limparAoAbrir);
    window.addEventListener("focus", limparAoAbrir);
    return () => {
      document.removeEventListener("visibilitychange", limparAoAbrir);
      window.removeEventListener("focus", limparAoAbrir);
    };
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid || !user?.termosAceitosEm || user.feedbackPromptDisabled) return undefined;
    const dataConvite = obterDataConviteFeedback(user.termosAceitosEm);
    if (!dataConvite) return undefined;
    if (Date.now() < dataConvite.getTime()) {
      const timeout = window.setTimeout(
        () => setFeedbackPromptCheck((count) => count + 1),
        Math.min(dataConvite.getTime() - Date.now(), 24 * 60 * 60 * 1000)
      );
      return () => window.clearTimeout(timeout);
    }

    const adiadoAte = Number(user.feedbackPromptSnoozedUntil || 0);
    if (adiadoAte > Date.now()) {
      const timeout = window.setTimeout(
        () => {
          feedbackPromptCheckedUid.current = null;
          setFeedbackPromptCheck((count) => count + 1);
        },
        adiadoAte - Date.now()
      );
      return () => window.clearTimeout(timeout);
    }

    if (feedbackPromptCheckedUid.current === user.uid) return undefined;
    feedbackPromptCheckedUid.current = user.uid;
    let active = true;
    getDoc(doc(db, "system_feedback", user.uid)).then((snapshot) => {
      if (active && !snapshot.exists() && feedbackSubmittedUid.current !== user.uid) {
        setFeedbackAutomatic(true);
        setFeedbackOpen(true);
      }
    }).catch((error) => {
      console.error("Erro ao verificar avaliação do sistema:", error);
    });

    return () => { active = false; };
  }, [
    user?.uid,
    user?.termosAceitosEm,
    user?.feedbackPromptDisabled,
    user?.feedbackPromptSnoozedUntil,
    feedbackPromptCheck,
  ]);

  useEffect(() => {
    if (!user?.uid) return undefined;

    return onSnapshot(
      query(collection(db, "direct_chats"), where("participants", "array-contains", user.uid)),
      (snapshot) => {
        const total = snapshot.docs.reduce(
          (quantidade, conversa) => quantidade + Number(conversa.data().unreadCounts?.[user.uid] || 0),
          0
        );
        setContagemDirects({ uid: user.uid, count: total });
      },
      (error) => {
        console.error("Erro ao atualizar o total de directs não lidos:", error);
      }
    );
  }, [user?.uid]);
  const limparNotificacaoParaFeed = useCallback(() => {
    setNotificacaoParaFeed(null);
  }, []);

  const abrirDirects = (contacto = null) => {
    setViewAtiva("dashboard");
    setTeacherProfile(null);
    setDirectTarget(contacto);
    setDirectOpen(true);
  };
  const abrirMeuPerfil = () => {
    setTeacherProfile(null);
    setAbrirHistoricoSolicitacoes(false);
    scrollContentToTop();
    setViewAtiva("perfil");
  };
  const abrirRelatorios = () => {
    scrollContentToTop();
    setViewAtiva("relatorios");
  };
  const selecionarAba = (tab) => {
    setViewAtiva("dashboard");
    setActiveTab(tab);
  };
  const handleNavigate = (card) => {
    if (!card) return;
    onNavigate(
      "calendar",
      card.key || card.disciplinaKey,
      card.ano || "2026",
      card.unidade,
      card.turma,
      perfilAtivo,
      card.syncId
    );
  };

  useEffect(() => {
    setActiveTab(isTeacher ? "inicio" : "dashboard");
    setViewAtiva("dashboard"); // Garante que volta para o dashboard ao mudar de perfil
  }, [perfilAtivo, isTeacher]);

  useEffect(() => {
    setSecoesVisiveis({});
  }, [user?.uid, perfilAtivo]);

  useEffect(() => {
    scrollContentToTop();
  }, [activeTab, viewAtiva, maisInicial, scrollContentToTop]);

  useEffect(() => {
    setAtalhosInicio(user?.atalhosInicio || []);
    setAtalhosPessoa(user?.atalhosPessoa || []);
    setAtalhosEntidade(user?.atalhosEntidade || []);
  }, [user?.uid, user?.atalhosInicio, user?.atalhosPessoa, user?.atalhosEntidade]);

  useEffect(() => {
    const cargos = [
      ...(Array.isArray(user?.cargos) ? user.cargos : []),
      user?.cargo,
    ].filter(Boolean).map((cargo) => String(cargo).toLowerCase());
    const multipleRoles = new Set(cargos).size > 1;
    const saved = user?.navbarItensPorCargo?.[perfilAtivo] ||
      (multipleRoles ? null : user?.navbarItens);
    setNavbarItens(saved);
  }, [user?.uid, user?.navbarItens, user?.navbarItensPorCargo, perfilAtivo]);

  const adicionarAtalhoPessoa = async (profile) => {
    if (!user?.uid || !profile?.id || profile.id === user.uid) return;
    const atalho = {
      id: profile.id,
      nome: profile.nome || "Professor",
      email: profile.email || "",
      unidade: profile.unidade || "",
      turmas: profile.turmas || "",
      disciplinas: profile.disciplinas || [],
      unidadesInativas: profile.unidadesInativas || [],
      turmasInativas: profile.turmasInativas || [],
      criadoEm: profile.criadoEm || null,
    };
    try {
      await updateDoc(doc(db, "users", user.uid), { atalhosPessoa: arrayUnion(atalho) });
      setAtalhosPessoa((atuais) => atuais.some((item) => item.id === atalho.id) ? atuais : [...atuais, atalho]);
    } catch (error) {
      console.error("Erro ao adicionar atalho de pessoa:", error);
    }
  };

  const isAdmin = perfilAtivo === "admin";
  const isNucleo = perfilAtivo === "nucleo";
  const feedbackManager = isNucleo;
  const isRegional = perfilAtivo === "regional";
  const isDirection = DIRECTION_ROLES.includes(perfilAtivo);
  const isManager = ADMIN_MANAGER_ROLES.includes(perfilAtivo) || isDirection;
  const podeConfigurar = isAdmin || isNucleo;
  const unidadesEscopo = useMemo(() => {
    if (isRegional) return extrairUnidades(user?.unidadesComando);
    if (isDirection) return extrairUnidades(user?.unidade);
    return null;
  }, [isRegional, isDirection, user?.unidadesComando, user?.unidade]);
  const unidadeFoco = useMemo(() => {
    if (!isDirection && !isTeacher) return null;
    return extrairUnidades(user?.unidade)[0] || null;
  }, [isDirection, isTeacher, user?.unidade]);
  const navItemsBase = isTeacher
    ? [
        { key: "inicio", title: "Início" },
        { key: "feed", title: "Feed" },
      ]
    : [
        { key: "dashboard", title: "Visão Geral" },
        ...(isManager ? [{ key: "usuarios", title: "Usuários" }] : []),
        ...(isDirection && !podeConfigurar ? [{ key: "calendario", title: "Calendário" }] : []),
        { key: "feed", title: "Feed" },
      ];
  const itensNavFiltrados = Array.isArray(navbarItens)
    ? navItemsBase.filter((item) => navbarItens.includes(item.key))
    : navItemsBase;
  const navItemsVisiveis = itensNavFiltrados.length ? itensNavFiltrados : navItemsBase;
  
  const alternarVisibilidade = (secao) => setSecoesVisiveis((atuais) => ({ ...atuais, [secao]: !atuais[secao] }));
  const renderSecao = (chave, titulo, conteudo) => (
    <SecaoComVisibilidade titulo={titulo} visivel={Boolean(secoesVisiveis[chave])} aoAlternar={() => alternarVisibilidade(chave)}>
      {conteudo}
    </SecaoComVisibilidade>
  );

  const handleOpenMore = () => {
    setMaisInicial(null);
    scrollContentToTop();
    setViewAtiva("mais");
  };
  const handleOpenMoreOption = (option) => {
    setMaisInicial(option);
    scrollContentToTop();
    setViewAtiva("mais");
  };
  const abrirNotificacao = (notificacao) => {
    if (notificacao.type?.startsWith("affiliation_")) {
      setAbrirHistoricoSolicitacoes(true);
      setViewAtiva("perfil");
    } else if (notificacao.type === "direct_message" && notificacao.sourceId) {
      abrirDirects({ chatId: notificacao.sourceId });
    } else if (notificacao.checkId) {
      setNotificacaoParaFeed(notificacao);
      selecionarAba("feed");
    } else {
      setViewAtiva("dashboard");
    }
  };

  const salvarConfiguracoes = (preferences) => {
    setNavbarItens(preferences.navbarItens);
    setAtalhosInicio(preferences.atalhosInicio);
    setAtalhosPessoa(preferences.atalhosPessoa);
    setAtalhosEntidade(preferences.atalhosEntidade);
    if (!preferences.navbarItens.includes(activeTab)) {
      setActiveTab(preferences.navbarItens[0] || (isTeacher ? "inicio" : "dashboard"));
    }
  };

  return (
    <div className="relative h-dvh overflow-hidden bg-white font-sans text-gray-800 flex flex-col sm:bg-[oklch(98.26%_0_0)]">
      
      <DashboardSidebar
        currentUser={user}
        activeRole={perfilAtivo}
        activeTab={activeTab}
        setActiveTab={selecionarAba}
        onProfile={abrirMeuPerfil}
        onDirects={() => abrirDirects()}
        onReports={isManager ? abrirRelatorios : undefined}
        onOpenMore={handleOpenMore} // <-- Passa a nova função
        onOpenMoreOption={handleOpenMoreOption}
        onRequests={(isAdmin || isNucleo) ? () => setViewAtiva("solicitacoes") : undefined}
        requestCount={solicitacoesPendentes}
        onNotifications={() => setViewAtiva("notificacoes")}
        notificationCount={notificacoesNaoLidas}
        directUnreadCount={directsNaoLidas}
        activeView={viewAtiva}
        onAssistant={() => setViewAtiva("agente")}
        onOpenSettings={() => setViewAtiva("configuracoes")}
        onFeedback={abrirFeedback}
        onViewFeedbacks={feedbackManager ? abrirFeedbacks : undefined}
        feedbackManager={feedbackManager}
        items={navItemsVisiveis}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
        perfisDisponiveis={perfisDisponiveis}
        onSwitchProfile={onSwitchProfile}
      />

      <div 
        className={`min-h-0 flex-1 flex flex-col w-full pt-0 px-0 pb-0 transition-all duration-300 sm:px-2 sm:pt-2 ${
          isSidebarCollapsed ? "lg:pl-[72px]" : "lg:pl-[260px]"
        }`}
      >
        <main className="relative flex h-[95dvh] max-h-full w-full min-h-0 flex-none flex-col overflow-hidden bg-white sm:rounded-xl sm:border sm:border-gray-200 sm:shadow-sm">
          
          {/* AQUI É ONDE A MÁGICA ACONTECE: Renderiza o MaisView se viewAtiva === "mais" */}
          <div id="dashboard-content-scroll" ref={contentScrollRef} className="flex-1 overflow-y-auto w-full">
            <div className={`mx-auto w-full max-w-[1200px] px-4 py-8 sm:px-8 ${viewAtiva === "solicitacoes" || viewAtiva === "notificacoes" ? "" : "hidden"}`}>
              <AffiliationRequestsControl
                user={user}
                canReview={isAdmin || isNucleo}
                inline
                open={viewAtiva === "solicitacoes"}
                onClose={() => setViewAtiva("dashboard")}
                onCountChange={atualizarContagemSolicitacoes}
              />
              <NotificationsBell
                user={user}
                open={viewAtiva === "notificacoes"}
                onClose={() => setViewAtiva("dashboard")}
                onOpenNotification={abrirNotificacao}
                onUnreadCountChange={atualizarContagemNotificacoes}
              />
            </div>
            {viewAtiva === "solicitacoes" || viewAtiva === "notificacoes" ? null : viewAtiva === "feedbacks" && feedbackManager ? (
              <div className="mx-auto w-full max-w-[1200px] px-4 py-8 sm:px-8">
                <FeedbackManagement onRate={abrirFeedback} />
              </div>
            ) : viewAtiva === "relatorios" ? (
              <div className="mx-auto w-full max-w-[1200px] px-4 py-8 sm:px-8">
                <DashboardReportsView
                  dados={dadosRelatorio}
                  currentUser={user}
                  perfilAtivo={perfilAtivo}
                  unidadesEscopo={unidadesEscopo}
                />
              </div>
            ) : viewAtiva === "perfil" ? (
              <div className="mx-auto w-full max-w-[1200px] px-4 py-8 sm:px-8">
                <ProfileModal
                  open
                  inline
                  onClose={() => setViewAtiva("dashboard")}
                  openRequestHistory={abrirHistoricoSolicitacoes}
                  onRequestHistoryClose={() => setAbrirHistoricoSolicitacoes(false)}
                />
              </div>
            ) : viewAtiva === "configuracoes" ? (
              <div className="mx-auto w-full max-w-[1200px] px-4 py-8 sm:px-8">
                <DashboardSettingsModal
                  user={user}
                  navItems={navItemsBase}
                  roleKey={perfilAtivo}
                  multipleRoles={[...(Array.isArray(user?.cargos) ? user.cargos : []), user?.cargo].filter(Boolean).map((cargo) => String(cargo).toLowerCase()).filter((cargo, index, cargos) => cargos.indexOf(cargo) === index).length > 1}
                  onClose={() => setViewAtiva("dashboard")}
                  onSave={salvarConfiguracoes}
                  onOpenProfile={() => setViewAtiva("perfil")}
                />
              </div>
            ) : viewAtiva === "agente" ? (
              <div className="h-full min-h-0 w-full overflow-hidden">
                <ChatPage onClose={() => setViewAtiva("dashboard")} />
              </div>
            ) : viewAtiva === "mais" ? (
              <div className="min-h-[740px] w-full">
                <div className="mx-auto w-full max-w-[1200px] px-4 py-8 sm:px-8">
                  {isTeacher ? (
                    <MaisProfessorModal
                      key={maisInicial ? `${maisInicial.id}:${maisInicial.tab || ""}` : "inicio"}
                      inline
                      abaInicial={maisInicial?.tab || "materia"}
                      onScreenChange={scrollContentToTop}
                      onClose={() => setViewAtiva("dashboard")}
                      onNavigate={handleNavigate}
                    />
                  ) : (
                    <MaisView
                      key={maisInicial ? `${maisInicial.id}:${maisInicial.mode || ""}` : "inicio"}
                      onClose={() => setViewAtiva("dashboard")}
                      onNavigate={handleNavigate}
                      perfilAtivo={user}
                      unidadesEscopo={unidadesEscopo}
                      onProfileOpen={(profile) => profile?.id ? setTeacherProfile(profile) : abrirMeuPerfil()}
                      initialTela={maisInicial?.id || null}
                      initialMode={maisInicial?.mode || "adicionar"}
                      onScreenChange={scrollContentToTop}
                    />
                  )}
                </div>
              </div>
            ) : (
              <div className="mx-auto w-full max-w-[1200px] px-4 py-8 sm:px-8">
                
                {isManager && activeTab === "dashboard" && (
                  <AdminOverview
                    unidadeFoco={unidadeFoco}
                    unidadesEscopo={unidadesEscopo}
                    cargoUsuario={perfilAtivo}
                    currentUser={user}
                    onProfileOpen={(profile) => profile?.id ? setTeacherProfile(profile) : abrirMeuPerfil()}
                    onDirects={isAdmin ? undefined : () => abrirDirects()}
                    solicitacoesVinculo={null}
                    atalhosInicio={atalhosInicio}
                    atalhosPessoa={atalhosPessoa}
                    atalhosEntidade={atalhosEntidade}
                    onNavigate={handleNavigate}
                    reportRequestPending={reportRequestPending}
                    onReportRequestHandled={() => setReportRequestPending(false)}
                    onReportDataChange={setDadosRelatorio}
                  />
                )}

                {isManager && activeTab === "usuarios" && (
                  <AdminUsers
                    unidadesEscopo={unidadesEscopo}
                    perfilAtivo={perfilAtivo}
                    currentUser={user}
                    onProfileOpen={(profile) => profile?.id ? setTeacherProfile(profile) : abrirMeuPerfil()}
                    onDirects={() => abrirDirects()}
                    onReports={abrirRelatorios}
                  />
                )}

                {podeConfigurar && activeTab === "turmas" && (
                  renderSecao("turmas", "Turmas", <TurmasAdmin
                    perfilAtivo={perfilAtivo}
                    unidadeFoco={unidadeFoco}
                    unidadesEscopo={unidadesEscopo}
                  />)
                )}

                {isDirection && !podeConfigurar && activeTab === "calendario" && (
                  renderSecao("calendario", "Calendário", <DirecaoCalendario perfilAtivo={perfilAtivo} />)
                )}

                {isTeacher && activeTab === "inicio" && (
                  <StartTab />
                )}

                {activeTab === "feed" && (
                  <FeedTab
                    user={user}
                    perfilAtivo={perfilAtivo}
                    unidadeFoco={unidadeFoco}
                    unidadesEscopo={unidadesEscopo}
                    focusNotification={notificacaoParaFeed}
                    onNotificationFocused={limparNotificacaoParaFeed}
                    onProfileOpen={(profile) => profile?.id ? setTeacherProfile(profile) : abrirMeuPerfil()}
                    onDirects={() => abrirDirects()}
                    onReports={isManager ? abrirRelatorios : undefined}
                  />
                )}

              </div>
            )}
          </div>
          {viewAtiva === "dashboard" && activeTab === "feed" && (
            <button
              type="button"
              onClick={() => contentScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" })}
              aria-label="Voltar ao topo do feed"
              className="absolute bottom-5 right-5 z-[80] flex h-11 w-11 items-center justify-center rounded-full bg-[#111] text-white shadow-lg transition hover:bg-black"
            >
              <ArrowUp size={19} />
            </button>
          )}
        </main>
      </div>

      <div className="hidden h-9 shrink-0 sm:block">
        <GlobalFooter />
      </div>

      <MobileBottomNav 
        onOpenMore={handleOpenMore}
        onOpenMoreOption={handleOpenMoreOption}
        onRequests={(isAdmin || isNucleo) ? () => setViewAtiva("solicitacoes") : undefined}
        requestCount={solicitacoesPendentes}
        onNotifications={() => setViewAtiva("notificacoes")}
        notificationCount={notificacoesNaoLidas}
        onDirects={() => abrirDirects()}
        directUnreadCount={directsNaoLidas}
        directsActive={directOpen}
        activeView={viewAtiva}
        onAssistant={() => setViewAtiva("agente")}
        onOpenSettings={() => setViewAtiva("configuracoes")}
        onFeedback={abrirFeedback}
        onViewFeedbacks={feedbackManager ? abrirFeedbacks : undefined}
        feedbackManager={feedbackManager}
        moreLabel={isTeacher ? "Sincronismos" : "Mais opções"}
        onProfile={abrirMeuPerfil}
        onProfileOpen={(profile) => profile?.id ? setTeacherProfile(profile) : abrirMeuPerfil()}
        perfisDisponiveis={perfisDisponiveis}
        onSwitchProfile={onSwitchProfile}
        onReports={isManager ? abrirRelatorios : undefined}
        onNavigate={handleNavigate}
        atalhosInicio={atalhosInicio}
        atalhosPessoa={atalhosPessoa}
        atalhosEntidade={atalhosEntidade}
        activeTab={activeTab}
        setActiveTab={selecionarAba}
        items={navItemsVisiveis}
      />

      {teacherProfile && (
        <TeacherProfileModal
          user={teacherProfile}
          perfilAtivo={perfilAtivo}
          unidadesEscopo={unidadesEscopo}
          onClose={() => setTeacherProfile(null)}
          onDirectMessage={!isAdmin && teacherProfile.id !== user?.uid ? abrirDirects : undefined}
          onAddShortcut={teacherProfile.id !== user?.uid ? adicionarAtalhoPessoa : undefined}
        />
      )}
      {directOpen && <DirectMessagesModal user={user} perfilAtivo={perfilAtivo} initialContact={directTarget} onClose={() => { setDirectOpen(false); setDirectTarget(null); }} />}
      {feedbackOpen && (
        <FeedbackModal
          user={user}
          activeRole={perfilAtivo}
          automatic={feedbackAutomatic}
          onClose={fecharFeedback}
          onSubmitted={() => {
            feedbackPromptCheckedUid.current = user?.uid || null;
            feedbackSubmittedUid.current = user?.uid || null;
          }}
        />
      )}
    </div>
  );
}