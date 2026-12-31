import { useState } from "react";
import { ArrowLeftRight, BarChart3, Bell, BookOpen, Bot, Building2, CalendarDays, FileSpreadsheet, FileText, GraduationCap, Home, LayoutGrid, Menu, MessageSquare, MessagesSquare, Plus, Settings, UserRound, Users } from "lucide-react";
import BottomSheetHandle from "./BottomSheetHandle";
import CountBadge from "./CountBadge";

export default function MobileBottomNav({
  onOpenMore,
  moreLabel = "Mais opções",
  activeTab,
  setActiveTab,
  onOpenSettings,
  onFeedback,
  onViewFeedbacks,
  feedbackManager = false,
  onRequests,
  requestCount = 0,
  onNotifications,
  notificationCount = 0,
  onDirects,
  directUnreadCount = 0,
  directsActive = false,
  activeView,
  onAssistant,
  items = [],
  onProfile,
  onProfileOpen,
  perfisDisponiveis = [],
  onSwitchProfile,
  onReports,
  onNavigate,
  atalhosInicio = [],
  atalhosPessoa = [],
  atalhosEntidade = []
}) {
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const icons = {
    dashboard: BarChart3,
    usuarios: Users,
    turmas: BookOpen,
    calendario: CalendarDays,
    inicio: Home,
    feed: MessageSquare,
  };
  const atalhosPrincipais = items.slice(0, 2);
  const atalhosInicioDisponiveis = {
    feed: { label: "Abrir o feed", icon: MessageSquare, action: () => setActiveTab("feed") },
    directs: { label: "Meus directs", icon: MessagesSquare, action: onDirects },
    profile: { label: "Meu perfil", icon: UserRound, action: onProfile },
    "relatorio-excel": { label: "Baixar relatório Excel", icon: FileText, action: onReports },
    "relatorio-pdf": { label: "Gerar relatório PDF", icon: FileText, action: onReports }
  };
  const iconesEntidade = { unidade: Building2, turma: GraduationCap, materia: BookOpen, sincronismo: FileSpreadsheet };
  const temAtalhos = atalhosInicio.length > 0 || atalhosPessoa.length > 0 || atalhosEntidade.length > 0;

  return (
    <>
      {/* 1. BARRA FIXA INFERIOR (Estilo Cal.com) */}
      <div className="fixed bottom-4 left-4 right-4 z-[90] flex items-center justify-between gap-2 sm:hidden">
        
        {/* Barra de Ícones Centrais */}
        <div className="flex flex-1 items-center justify-around rounded-full border border-gray-200 bg-white/90 px-2 py-2 shadow-xl backdrop-blur-md">
          {atalhosPrincipais.map((item) => {
            const Icon = icons[item.key] || LayoutGrid;
            return <button key={item.key} type="button" onClick={() => setActiveTab(item.key)} aria-label={item.title} className={`flex h-10 w-10 items-center justify-center rounded-full transition ${activeTab === item.key ? "bg-gray-100 text-black" : "text-gray-500 hover:bg-gray-50"}`}><Icon size={20} /></button>;
          })}

          {onDirects && (
            <button type="button" onClick={onDirects} aria-label="Directs" title="Directs" className={`relative flex h-10 w-10 items-center justify-center rounded-full transition ${directsActive ? "bg-gray-100 text-black" : "text-gray-500 hover:bg-gray-50"}`}>
              <MessagesSquare size={20} />
              <CountBadge count={directUnreadCount} compact className="absolute -right-0.5 -top-0.5 ring-2 ring-white" />
            </button>
          )}
          {onNotifications && (
            <button type="button" onClick={onNotifications} aria-label={`Notificações${notificationCount > 0 ? `: ${notificationCount} não lidas` : ""}`} title="Notificações" className={`relative flex h-10 w-10 items-center justify-center rounded-full transition ${activeView === "notificacoes" ? "bg-gray-100 text-black" : "text-gray-500 hover:bg-gray-50"}`}>
              <Bell size={20} />
              <CountBadge count={notificationCount} compact className="absolute -right-0.5 -top-0.5 ring-2 ring-white" />
            </button>
          )}

          {/* Botão de 3 pontinhos */}
          <button type="button" onClick={() => setIsSheetOpen(true)} aria-label="Abrir menu" className="flex h-10 w-10 items-center justify-center rounded-full text-gray-500 hover:bg-gray-50">
            <Menu size={20} />
          </button>
        </div>

        {/* Botão de acesso ao painel adicional */}
        <button type="button" onClick={onOpenMore} aria-label={moreLabel} title={moreLabel} className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#111] text-white shadow-lg transition hover:bg-black">
          <Plus size={24} />
        </button>
      </div>

      {/* 2. MODAL DESLIZANTE (BOTTOM SHEET) DOS 3 PONTINHOS */}
      {isSheetOpen && (
        <div className="fixed inset-0 z-[100] sm:hidden">
          {/* Fundo escuro */}
          <div 
            className="absolute inset-0 bg-black/40 backdrop-blur-sm transition-opacity" 
            onClick={() => setIsSheetOpen(false)} 
          />
          
          {/* Conteúdo do Modal */}
          <div className="absolute bottom-0 left-1/2 max-h-[85dvh] w-full max-w-xl -translate-x-1/2 overflow-y-auto rounded-t-[24px] bg-white px-6 pb-[max(48px,env(safe-area-inset-bottom))] font-sans animate-slide-up shadow-2xl">
            <BottomSheetHandle onClose={() => setIsSheetOpen(false)} />
            <div className="mb-6" />

            <div className="flex flex-col gap-1">
              {items.slice(2).map((item) => {
                const Icon = icons[item.key] || LayoutGrid;
                return <SheetItem key={item.key} icon={Icon} label={item.title} onClick={() => { setIsSheetOpen(false); setActiveTab(item.key); }} />;
              })}

              {onRequests && <SheetItem icon={UserRound} label="Solicitações" badge={requestCount} onClick={() => { setIsSheetOpen(false); onRequests(); }} />}
              {onAssistant && <SheetItem icon={Bot} label="Conversar com o bot" onClick={() => { setIsSheetOpen(false); onAssistant(); }} />}

              {(items.length > 2 || onRequests || onAssistant || temAtalhos) && <div className="my-3 h-px w-full bg-gray-100" />}

              {temAtalhos && (
                <section aria-label="Atalhos">
                  <h2 className="px-4 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Atalhos</h2>
                  {atalhosInicio.map((atalho) => {
                    const item = atalhosInicioDisponiveis[atalho];
                    if (!item?.action) return null;
                    return <SheetItem key={`inicio-${atalho}`} icon={item.icon} label={item.label} onClick={() => { setIsSheetOpen(false); item.action(); }} />;
                  })}
                  {atalhosPessoa.map((pessoa) => (
                    <SheetItem
                      key={`pessoa-${pessoa.id}`}
                      icon={UserRound}
                      label={pessoa.nome || pessoa.email || "Perfil salvo"}
                      onClick={() => { setIsSheetOpen(false); onProfileOpen?.(pessoa); }}
                    />
                  ))}
                  {atalhosEntidade.map((atalho) => {
                    const Icon = iconesEntidade[atalho.tipo] || LayoutGrid;
                    return <SheetItem
                      key={`entidade-${atalho.id}`}
                      icon={Icon}
                      label={atalho.menuLabel || atalho.label || "Atalho"}
                      onClick={() => { setIsSheetOpen(false); onNavigate?.(atalho); }}
                    />;
                  })}
                </section>
              )}
              
              {perfisDisponiveis.length > 1 && onSwitchProfile && (
                <SheetItem
                  icon={ArrowLeftRight}
                  label="Trocar perfil"
                  onClick={() => { setIsSheetOpen(false); onSwitchProfile(); }}
                />
              )}
              <SheetItem icon={Settings} label="Configurações" onClick={() => { setIsSheetOpen(false); onOpenSettings(); }} />
              {feedbackManager ? (
                <>
                  <div className="my-3 h-px w-full bg-gray-100" />
                  <h2 className="px-4 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Avaliar os sincronismos</h2>
                  <SheetItem icon={MessageSquare} label="Ver avaliações" onClick={() => { setIsSheetOpen(false); onViewFeedbacks?.(); }} />
                  <SheetItem icon={MessageSquare} label="Avaliar os sincronismos" onClick={() => { setIsSheetOpen(false); onFeedback?.(); }} />
                </>
              ) : (
                <SheetItem icon={MessageSquare} label="Avaliar os sincronismos" onClick={() => { setIsSheetOpen(false); onFeedback?.(); }} />
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// Componente de linha para o menu
function SheetItem({ icon: Icon, label, onClick, badge = 0 }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center justify-between rounded-xl px-4 py-3 text-left transition-colors hover:bg-gray-50 active:bg-gray-100"
    >
      <div className="flex min-w-0 items-center gap-3">
        <Icon size={20} className="text-gray-700" strokeWidth={2} />
        <span className="min-w-0 flex-1 text-[15px] font-medium text-gray-900">{label}</span>
      </div>
      <CountBadge count={badge} />
    </button>
  );
}