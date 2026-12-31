import { useState } from "react";
import {
  BarChart3, BookOpen, CalendarDays, LayoutGrid,
  MessageSquare, Plus, Settings, UserCircle, Users, UserRound, Bot, Bell, Search,
  FileText, Home, ChevronRight, ChevronLeft, Menu, ArrowLeftRight
} from "lucide-react";
import { obterMaisOpcoes } from "./maisOptions";
import CountBadge from "./CountBadge";

function normalizarBusca(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export default function DashboardSidebar({
  currentUser,
  activeRole,
  activeTab,
  setActiveTab,
  onProfile,
  onDirects,
  onReports,
  onOpenMore,
  onOpenMoreOption,
  onRequests,
  requestCount = 0,
  onNotifications,
  notificationCount = 0,
  directUnreadCount = 0,
  activeView,
  onAssistant,
  onOpenSettings,
  onFeedback,
  onViewFeedbacks,
  feedbackManager = false,
  items = [],
  isCollapsed,
  onToggleCollapse
  ,
  perfisDisponiveis = [],
  onSwitchProfile
}) {
  const [maisExpanded, setMaisExpanded] = useState(false);
  const [feedbackExpanded, setFeedbackExpanded] = useState(false);
  const [buscaMenu, setBuscaMenu] = useState("");
  const icons = {
    dashboard: BarChart3,
    usuarios: Users,
    turmas: BookOpen,
    calendario: CalendarDays,
    inicio: Home,
    feed: MessageSquare,
  };
  const opcoesMais = activeRole === "professor"
    ? [
        { id: "materia", label: "Explorar por matéria", tab: "materia" },
        { id: "turma", label: "Explorar por turma", tab: "turma" },
      ]
    : obterMaisOpcoes({ cargo: activeRole }).filter((option) => option.mode === "adicionar");
  const maisLabel = activeRole === "professor" ? "Sincronismos" : "Mais opções";
  const cargoAtual = String(currentUser?.cargo || activeRole || "").trim().toLowerCase();
  const cargoLabel = {
    admin: "Administrador",
    regional: "Regional",
    nucleo: "Núcleo",
    diretor: "Diretor",
    direcao: "Direção",
    coordenador: "Coordenador",
    professor: "Professor",
  }[cargoAtual] || currentUser?.cargo || activeRole || "Cargo";
  const opcoesPesquisa = [
    ...items.map((item) => ({
      id: `tab-${item.key}`,
      label: item.title,
      grupo: "Navegação",
      Icon: icons[item.key] || LayoutGrid,
      textoBusca: item.title,
      selecionar: () => setActiveTab(item.key),
    })),
    {
      id: "mais-opcoes",
      label: maisLabel,
      grupo: "Navegação",
      Icon: Plus,
      textoBusca: "mais opções sincronismos adicionar cadastrar criar",
      selecionar: () => onOpenMore?.(),
    },
    ...opcoesMais.map((option) => ({
      id: `mais-${option.mode || option.tab}-${option.id}`,
      label: option.label,
      grupo: "Mais opções",
      Icon: option.icon || LayoutGrid,
      textoBusca: `${option.label} ${option.desc || ""} ${option.id} ${option.mode === "adicionar" ? "cadastrar adicionar criar" : ""}`,
      selecionar: () => onOpenMoreOption?.(option),
    })),
    ...(onRequests ? [{
      id: "solicitacoes",
      label: "Solicitações",
      grupo: "Navegação",
      Icon: UserRound,
      textoBusca: "solicitações vínculos",
      selecionar: onRequests,
    }] : []),
    ...(onNotifications ? [{
      id: "notificacoes",
      label: "Notificações",
      grupo: "Navegação",
      Icon: Bell,
      textoBusca: "notificações avisos",
      selecionar: onNotifications,
    }] : []),
    ...(onAssistant ? [{
      id: "agente",
      label: "Conversar com o bot",
      grupo: "Navegação",
      Icon: Bot,
      textoBusca: "conversar bot assistente",
      selecionar: onAssistant,
    }] : []),
    ...(onDirects ? [{
      id: "directs",
      label: "Directs",
      grupo: "Navegação",
      Icon: MessageSquare,
      textoBusca: "direct mensagens",
      selecionar: onDirects,
    }] : []),
    ...(onReports ? [{
      id: "relatorios",
      label: "Relatórios",
      grupo: "Navegação",
      Icon: FileText,
      textoBusca: "relatórios",
      selecionar: onReports,
    }] : []),
    ...(onOpenSettings ? [{
      id: "configuracoes",
      label: "Configurações",
      grupo: "Conta",
      Icon: Settings,
      textoBusca: "configurações ajustes",
      selecionar: onOpenSettings,
    }] : []),
    ...(feedbackManager ? [
      {
        id: "feedbacks",
        label: "Ver avaliações",
        grupo: "Conta",
        Icon: MessageSquare,
        textoBusca: "feedback avaliações usuários",
        selecionar: onViewFeedbacks,
      },
      {
        id: "dar-feedback",
        label: "Avaliar os sincronismos",
        grupo: "Conta",
        Icon: MessageSquare,
        textoBusca: "feedback avaliar sistema",
        selecionar: onFeedback,
      },
    ] : [{
      id: "feedback",
      label: "Avaliar os sincronismos",
      grupo: "Conta",
      Icon: MessageSquare,
      textoBusca: "feedback avaliar sistema",
      selecionar: onFeedback,
    }]),
  ];
  const termoPesquisa = normalizarBusca(buscaMenu);
  const resultadosPesquisa = termoPesquisa
    ? opcoesPesquisa.filter((option) => normalizarBusca(`${option.label} ${option.textoBusca}`).includes(termoPesquisa)).slice(0, 8)
    : [];

  const selecionarResultadoPesquisa = (option) => {
    option.selecionar?.();
    setBuscaMenu("");
    setMaisExpanded(false);
  };

  return (
    <aside 
      className={`hidden lg:flex fixed inset-y-0 left-0 z-40 flex-col bg-[oklch(98.26%_0_0)] transition-all duration-300 ${
        isCollapsed ? "w-[72px]" : "w-[260px]"
      }`}
    >
      {/* Topo */}
      <header className={`relative flex h-[72px] items-center shrink-0 ${isCollapsed ? "justify-center px-0" : "justify-between gap-2 px-3"}`}>
        {!isCollapsed && (
          <div className="relative min-w-0 flex-1">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              value={buscaMenu}
              onChange={(event) => setBuscaMenu(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") setBuscaMenu("");
                if (event.key === "Enter" && resultadosPesquisa[0]) selecionarResultadoPesquisa(resultadosPesquisa[0]);
              }}
              placeholder="Buscar opção..."
              aria-label="Buscar opções da barra lateral"
              aria-controls="dashboard-sidebar-search-results"
              aria-expanded={Boolean(termoPesquisa)}
              className="h-10 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-[13px] font-medium text-gray-800 outline-none transition placeholder:text-gray-400 focus:border-gray-400 focus:ring-2 focus:ring-gray-100"
            />
            {termoPesquisa && (
              <div id="dashboard-sidebar-search-results" role="listbox" className="absolute left-0 right-0 top-[calc(100%+8px)] z-[60] max-h-[min(60vh,420px)] overflow-y-auto rounded-xl border border-gray-200 bg-white p-1.5 shadow-xl">
                {resultadosPesquisa.length ? resultadosPesquisa.map((option) => {
                  const Icon = option.Icon;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="option"
                      aria-selected="false"
                      onClick={() => selecionarResultadoPesquisa(option)}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition hover:bg-gray-100"
                    >
                      <Icon size={16} className="shrink-0 text-gray-500" />
                      <span className="min-w-0 flex-1 truncate text-xs font-semibold text-gray-800">{option.label}</span>
                      <span className="shrink-0 text-[10px] font-medium text-gray-400">{option.grupo}</span>
                    </button>
                  );
                }) : (
                  <p className="px-3 py-2 text-xs font-medium text-gray-500">Nenhuma opção encontrada.</p>
                )}
              </div>
            )}
          </div>
        )}

        <button 
          onClick={() => {
            setBuscaMenu("");
            onToggleCollapse?.();
          }}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-gray-400 transition hover:bg-gray-300/50 hover:text-gray-700"
          title={isCollapsed ? "Expandir menu" : "Recolher menu"}
        >
          {isCollapsed ? <Menu size={20} /> : <ChevronLeft size={20} />}
        </button>
      </header>

      {/* Navegação */}
      <nav className={`flex-1 overflow-y-auto py-2 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:'none'] [scrollbar-width:'none'] ${isCollapsed ? "px-2" : "px-3"}`}>
        <div className="space-y-0.5">
          {items.map((item) => {
            const Icon = icons[item.key] || LayoutGrid;
            const active = activeTab === item.key;
            return (
              <SidebarItem
                key={item.key}
                icon={Icon}
                label={item.title}
                active={active}
                onClick={() => setActiveTab(item.key)}
                collapsed={isCollapsed}
              />
            );
          })}
        </div>

        <div className="mt-8">
          <div className="space-y-0.5">
            <SidebarItem
              icon={Plus}
              label={maisLabel}
              active={activeView === "mais"}
              onClick={() => {
                setMaisExpanded(true);
                onOpenMore?.();
              }}
              onExpand={() => setMaisExpanded((expanded) => !expanded)}
              expanded={maisExpanded}
              hasArrow
              collapsed={isCollapsed}
            />
            {maisExpanded && !isCollapsed && (
              <div className="ml-8 border-l border-gray-200 pl-2">
                {opcoesMais.map((option) => (
                  <button
                    key={`${option.mode || option.tab}-${option.id}`}
                    type="button"
                    onClick={() => onOpenMoreOption?.(option)}
                    className="flex w-full items-center rounded-lg px-3 py-2 text-left text-xs font-medium text-gray-600 transition hover:bg-gray-200/50 hover:text-gray-950"
                  >
                    <span className="truncate">{option.label}</span>
                  </button>
                ))}
              </div>
            )}
            {onRequests && <SidebarItem icon={UserRound} label="Solicitações" active={activeView === "solicitacoes"} onClick={onRequests} badge={requestCount} collapsed={isCollapsed} />}
            {onNotifications && <SidebarItem icon={Bell} label="Notificações" active={activeView === "notificacoes"} onClick={onNotifications} badge={notificationCount} collapsed={isCollapsed} />}
            {onAssistant && <SidebarItem icon={Bot} label="Conversar com o bot" onClick={onAssistant} collapsed={isCollapsed} />}
            {onDirects && <SidebarItem icon={MessageSquare} label="Directs" onClick={onDirects} badge={directUnreadCount} collapsed={isCollapsed} />}
            {onReports && <SidebarItem icon={FileText} label="Relatórios" active={activeView === "relatorios"} onClick={onReports} collapsed={isCollapsed} />}
          </div>
        </div>
      </nav>

      {/* Rodapé da Sidebar */}
      <div className={`shrink-0 py-3 flex flex-col gap-2 border-t border-gray-200/60 ${isCollapsed ? "px-2" : "px-3"}`}>
        
        {/* Configurações */}
        <div className="space-y-0.5">
          {perfisDisponiveis.length > 1 && onSwitchProfile && (
            <SidebarItem
              icon={ArrowLeftRight}
              label="Trocar perfil"
              onClick={onSwitchProfile}
              collapsed={isCollapsed}
            />
          )}
          <SidebarItem icon={Settings} label="Configurações" active={activeView === "configuracoes"} onClick={onOpenSettings} collapsed={isCollapsed} />
          {feedbackManager ? (
            <div>
              <SidebarItem
                icon={MessageSquare}
                label="Avaliar os sincronismos"
                active={activeView === "feedbacks"}
                onClick={() => {
                  setFeedbackExpanded(true);
                  onViewFeedbacks?.();
                }}
                onExpand={() => setFeedbackExpanded((expanded) => !expanded)}
                expanded={feedbackExpanded}
                hasArrow
                collapsed={isCollapsed}
              />
              {feedbackExpanded && !isCollapsed && (
                <div className="ml-8 border-l border-gray-200 pl-2">
                  <button type="button" onClick={onViewFeedbacks} className="flex w-full items-center rounded-lg px-3 py-2 text-left text-xs font-medium text-gray-600 transition hover:bg-gray-200/50 hover:text-gray-950">
                    Ver avaliações
                  </button>
                  <button type="button" onClick={onFeedback} className="flex w-full items-center rounded-lg px-3 py-2 text-left text-xs font-medium text-gray-600 transition hover:bg-gray-200/50 hover:text-gray-950">
                    Avaliar os sincronismos
                  </button>
                </div>
              )}
            </div>
          ) : (
            <SidebarItem icon={MessageSquare} label="Avaliar os sincronismos" onClick={onFeedback} collapsed={isCollapsed} />
          )}
        </div>
        
        {/* Perfil e Sair */}
        <div className="space-y-0.5 mt-1">
          <button 
            onClick={onProfile} 
            className={`w-full flex items-center rounded-lg transition-colors hover:bg-gray-200/60 ${
              isCollapsed ? "justify-center p-2" : "gap-3 p-2"
            }`}
          >
            <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#111] text-sm font-bold text-white">
              {currentUser?.nome ? currentUser.nome.charAt(0).toUpperCase() : <UserCircle size={16} />}
              <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-500 border-2 border-[#F9FAFB] rounded-full"></span>
            </div>
            
            {!isCollapsed && (
              <div className="flex flex-col min-w-0 flex-1 text-left">
                <span className="text-[13px] font-bold text-gray-800 truncate">
                  {currentUser?.nome || "Usuário"}
                </span>
                <span className="text-[11px] font-medium text-gray-500 capitalize truncate">
                  {cargoLabel}
                </span>
              </div>
            )}
          </button>

        </div>
      </div>
    </aside>
  );
}

function SidebarItem({ icon: Icon, label, active, onClick, onExpand, expanded, hasArrow, collapsed, danger, badge }) {
  return (
    <div className={`group flex w-full items-center rounded-lg transition-colors ${
      active
        ? "bg-gray-200/60 text-gray-800 font-semibold"
        : danger
          ? "text-rose-600 hover:bg-rose-50 font-medium"
          : "text-gray-600 font-medium hover:bg-gray-200/50 hover:text-gray-800"
    }`}>
      <button type="button" onClick={onClick} title={collapsed ? label : undefined} className={`flex min-w-0 flex-1 items-center ${
        collapsed ? "relative justify-center p-2.5" : "gap-3 px-3 py-2 text-left"
      }`}>
        <Icon size={18} className={`shrink-0 ${active ? "text-gray-700" : danger ? "text-rose-500 group-hover:text-rose-700" : "text-gray-500 group-hover:text-gray-700"}`} strokeWidth={2} />
        {!collapsed && <span className="min-w-0 flex-1 truncate text-[14px]">{label}</span>}
        {collapsed
          ? <CountBadge count={badge} compact className="absolute -right-1 -top-1" />
          : <CountBadge count={badge} />}
      </button>
      {hasArrow && !collapsed && (
        <button type="button" onClick={onExpand || onClick} aria-label={`${expanded ? "Recolher" : "Expandir"} ${label}`} aria-expanded={expanded} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-gray-400 transition hover:bg-gray-300/50 hover:text-gray-700">
          <ChevronRight size={16} className={`transition-transform ${expanded ? "rotate-90" : ""}`} />
        </button>
      )}
    </div>
  );
}