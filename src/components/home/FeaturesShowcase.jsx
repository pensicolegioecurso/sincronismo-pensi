import { useState } from "react";
import { useOptionalThirdPartyContentConsent } from "../privacy/optionalThirdPartyContent";
import { 
  Home, Link as LinkIcon, Calendar as CalendarIcon, Clock, Users, LayoutGrid, 
  Route, Zap, BarChart2, HelpCircle, Download, Filter, 
  ChevronDown, ArrowDownRight, ArrowUpRight, Info,
  Lock, Wifi, BatteryFull, Search, MessageSquare, Send, Sparkles, Plus,
  PanelLeft, ChevronLeft, ChevronRight, RotateCw, Share, PlusSquare
} from "lucide-react";

export default function FeaturesShowcase() {
  const [activeTab, setActiveTab] = useState("dashboard");
  const allowExternalImages = useOptionalThirdPartyContentConsent();

  const tabs = [
    { id: "calendar", label: "Calendário" },
    { id: "dashboard", label: "Painel" },
    { id: "feed", label: "Feed" },
    { id: "assistant", label: "Assistente" },
  ];

  return (
    <section className="py-24 px-4 sm:px-6 bg-[#F9FAFB] font-sans flex flex-col items-center overflow-hidden">
      <div className="w-full max-w-[1100px] mx-auto">
        
        {/* Botões de Seleção (Tabs) */}
        <div className="flex bg-gray-100/80 p-1.5 rounded-xl w-fit mb-8 border border-gray-200/60 overflow-x-auto max-w-full">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-5 py-2 rounded-lg text-sm font-medium transition-all duration-200 whitespace-nowrap ${
                activeTab === tab.id 
                  ? "bg-white text-[#111] shadow-sm" 
                  : "text-gray-500 hover:text-gray-800"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <p className="text-gray-500 text-sm mb-6">
          Uma visão completa de tudo o que acontece na sua rotina escolar.
        </p>

        {/* Tela do iMac */}
        <div className="w-full rounded-2xl overflow-hidden  shadow-2xl relative flex flex-col">
          
          {/* 1. BARRA DO SISTEMA (Topo - Cor de fundo sólida/translúcida) */}
          <div className="relative z-20 bg-[#E5E7EB]/90 backdrop-blur-md flex items-center justify-between px-4 py-2 text-[13px] text-gray-800 font-medium w-full border-b border-gray-400/20">
             <div className="flex items-center gap-5">
                <span className="text-base"></span>
                <span className="font-bold">Safari</span>
                <span className="hidden sm:inline">File</span>
                <span className="hidden sm:inline">Edit</span>
                <span className="hidden sm:inline">View</span>
                <span className="hidden sm:inline">Window</span>
                <span className="hidden sm:inline">Help</span>
             </div>
             <div className="flex items-center gap-3">
                <span className="flex items-center gap-1 text-[11px] font-semibold">
                  <span className="w-3 h-3 bg-gray-400/50 rounded-sm"></span> Design review in 5m
                </span>
                <BatteryFull size={16} />
                <Wifi size={16} />
                <Search size={16} />
                <span className="text-[12px] font-medium ml-1">Mon 2 Nov 9:55</span>
             </div>
          </div>

          {/* 2. ÁREA DO WALLPAPER (Fundo da tela) */}
          <div className="relative w-full flex-1">
            
            {/* Imagem do Escritório */}
            <div className="absolute inset-0 z-0">
              {allowExternalImages && (
                <img
                  src="https://images.unsplash.com/photo-1497215728101-856f4ea42174?q=80&w=2000&auto=format&fit=crop"
                  alt=""
                  className="w-full h-full object-cover opacity-60 grayscale mix-blend-multiply"
                />
              )}
              <div className="absolute inset-0 bg-white/30 backdrop-blur-[1px]" />
            </div>

            {/* 3. JANELA DO NAVEGADOR (Suspensa no wallpaper) */}
            <div className="relative z-10 m-4 sm:m-8 bg-[#F3F4F6]/95 backdrop-blur-md rounded-xl shadow-[0_20px_50px_-12px_rgba(0,0,0,0.3)] border border-gray-300/50 flex flex-col overflow-hidden max-h-[600px]">
              
              {/* Cabeçalho do Navegador */}
              <div className="flex items-center px-4 py-2.5 border-b border-gray-200/60 gap-4">
                <div className="flex gap-2 shrink-0">
                  <div className="w-3 h-3 rounded-full bg-[#FF5F56] border border-[#E0443E]" />
                  <div className="w-3 h-3 rounded-full bg-[#FFBD2E] border border-[#DEA123]" />
                  <div className="w-3 h-3 rounded-full bg-[#27C93F] border border-[#1AAB29]" />
                </div>

                <div className="flex items-center gap-3 text-gray-500 shrink-0">
                  <PanelLeft size={14} />
                  <ChevronLeft size={14} className="text-gray-300" />
                  <ChevronRight size={14} className="text-gray-300" />
                </div>

                <div className="flex-1 flex justify-center">
                  <div className="bg-white flex items-center gap-2 px-3 py-1 rounded-md text-[11px] text-gray-600 shadow-sm border border-gray-200 w-full max-w-sm justify-between">
                    <div className="flex items-center gap-2">
                      <Lock size={10} className="text-gray-400" />
                      app.sincronismo.com/{activeTab}
                    </div>
                    <RotateCw size={10} className="text-gray-400" />
                  </div>
                </div>

                <div className="flex items-center gap-3 text-gray-500 shrink-0">
                  <Share size={14} />
                  <PlusSquare size={14} />
                  <div className="w-4 h-4 border border-gray-400 rounded-sm" />
                </div>
              </div>

              {/* 4. TELA DO APP (Dashboard) */}
              <div className="bg-white flex flex-1 overflow-hidden h-[500px]">
                
                {/* Sidebar Interna */}
                <div className="w-[220px] border-r border-gray-100 p-4 flex flex-col gap-1 shrink-0 bg-white hidden sm:flex">
                  <div className="flex items-center gap-3 px-2 mb-6">
                    <div className="w-8 h-8 rounded-full bg-[#111] text-white flex items-center justify-center font-bold text-xs">L</div>
                    <span className="text-sm font-semibold text-gray-800">Lena Brandt</span>
                  </div>

                  <div className="flex flex-col gap-0.5">
                    <SidebarItem icon={Home} label="Home" />
                    <SidebarItem icon={LinkIcon} label="Links" />
                    <SidebarItem icon={CalendarIcon} label="Bookings" />
                    <SidebarItem icon={Clock} label="Availability" />
                    <SidebarItem icon={Users} label="Teams" />
                    <SidebarItem icon={LayoutGrid} label="Apps" />
                    <SidebarItem icon={Zap} label="Workflows" />
                    <SidebarItem icon={BarChart2} label="Visão Geral" active={activeTab === "dashboard"} />
                    <SidebarItem icon={MessageSquare} label="Feed" active={activeTab === "feed"} />
                    <SidebarItem icon={Sparkles} label="Assistente" active={activeTab === "assistant"} />
                  </div>

                  {activeTab === "dashboard" && (
                    <div className="flex flex-col gap-0.5 mt-2 ml-9 border-l border-gray-100 pl-2">
                      <span className="text-[12px] text-gray-500 py-1.5 px-2 hover:bg-gray-50 rounded-md cursor-pointer">Routing</span>
                      <span className="text-[12px] text-gray-500 py-1.5 px-2 hover:bg-gray-50 rounded-md cursor-pointer">Out of office</span>
                    </div>
                  )}

                  <div className="mt-auto pt-4">
                    <SidebarItem icon={HelpCircle} label="Help" />
                  </div>
                </div>

                {/* Conteúdo Dinâmico */}
                <div className="flex-1 bg-[#FAFAFA] overflow-y-auto">
                  {activeTab === "dashboard" && (
                    <div className="p-6 md:p-8">
                      <div className="mb-6">
                        <h2 className="text-2xl font-bold text-[#111]">Visão Geral</h2>
                        <p className="text-sm text-gray-500 mt-1">View booking insights across your events</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mb-6">
                        <button className="flex items-center gap-2 bg-gray-100 px-3 py-1.5 rounded-lg text-[13px] font-medium text-gray-700">
                          <div className="w-4 h-4 rounded-full bg-black text-white flex items-center justify-center text-[9px]">N</div>
                          Team: Northwind Sales
                          <ChevronDown size={14} className="text-gray-400" />
                        </button>
                        <button className="flex items-center gap-2 bg-gray-100 px-3 py-1.5 rounded-lg text-[13px] font-medium text-gray-700">
                          <Filter size={14} /> Filter
                        </button>
                        <div className="flex-1" />
                        <button className="flex items-center gap-2 bg-gray-100 px-3 py-1.5 rounded-lg text-[13px] font-medium text-gray-700">
                          <Download size={14} /> Download
                        </button>
                      </div>
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
                          <div className="border-b border-gray-100 p-3 px-4 bg-gray-50/50"><h3 className="text-sm font-semibold text-gray-800">Performance</h3></div>
                          <div className="grid grid-cols-2 divide-y divide-gray-100">
                            <MetricCard label="Average ratings" value="4.4" trend="0%" trendUp={true} />
                            <MetricCard label="No-Show (..." value="2" trend="-33%" trendUp={false} />
                            <MetricCard label="No-Show (..." value="10" trend="0%" trendUp={true} />
                            <MetricCard label="CSAT score" value="89.7" trend="-5%" trendUp={false} />
                          </div>
                        </div>
                        <div className="bg-white border border-gray-200 rounded-xl shadow-sm">
                          <div className="border-b border-gray-100 p-3 px-4 flex items-center gap-1.5 bg-gray-50/50"><h3 className="text-sm font-semibold text-gray-800">Events</h3><Info size={14} className="text-gray-400" /></div>
                          <div className="p-6 flex flex-col items-center justify-center">
                            <div className="relative w-40 h-40 rounded-full border-[20px] border-[#1c1c1c] flex items-center justify-center shadow-inner">
                              <div className="absolute top-0 left-0 w-full h-full rounded-full border-[20px] border-gray-300 border-r-transparent border-b-transparent transform -rotate-45" />
                              <div className="text-center z-10"><span className="block text-2xl font-bold text-gray-900">130</span><span className="block text-[10px] text-gray-500">Total events</span></div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {activeTab === "calendar" && (
                    <div className="p-6 md:p-8 h-full flex flex-col">
                      <div className="flex justify-between items-center mb-6">
                        <div>
                          <h2 className="text-2xl font-bold text-[#111]">Calendário</h2>
                          <p className="text-sm text-gray-500 mt-1">Novembro de 2024</p>
                        </div>
                        <button className="bg-[#111] text-white px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2">
                          <Plus size={16} /> Novo Evento
                        </button>
                      </div>
                      <div className="bg-white border border-gray-200 rounded-xl flex-1 p-4 flex flex-col">
                        <div className="grid grid-cols-7 gap-2 mb-2 text-center text-xs font-semibold text-gray-500">
                          {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(d => <div key={d}>{d}</div>)}
                        </div>
                        <div className="grid grid-cols-7 gap-2 flex-1">
                          {[...Array(30)].map((_, i) => {
                            const day = i + 1;
                            const isToday = day === 12;
                            const hasEvent = [4, 9, 12, 18, 25].includes(day);
                            return (
                              <div key={i} className={`border border-gray-100 rounded-lg p-2 flex flex-col gap-1 ${isToday ? 'bg-gray-50' : ''}`}>
                                <span className={`text-xs font-medium w-6 h-6 flex items-center justify-center rounded-full ${isToday ? 'bg-[#111] text-white' : 'text-gray-700'}`}>{day}</span>
                                {hasEvent && (
                                  <div className="bg-gray-100 text-gray-800 text-[10px] px-1.5 py-0.5 rounded truncate">Aula 09:00</div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                  {activeTab === "feed" && (
                    <div className="p-6 md:p-8 max-w-[600px] mx-auto">
                      <div className="mb-6">
                        <h2 className="text-2xl font-bold text-[#111]">Feed da Escola</h2>
                        <p className="text-sm text-gray-500 mt-1">Acompanhe os últimos comunicados e avisos.</p>
                      </div>
                      <div className="flex flex-col gap-4">
                        {[
                          { author: "Diretoria", time: "Há 2 horas", title: "Reunião Pedagógica", text: "Lembrando que nesta sexta-feira teremos nossa reunião de alinhamento às 14h." },
                          { author: "Coordenação", time: "Ontem", title: "Entrega de Notas", text: "O prazo para lançamento das notas do 3º bimestre encerra na próxima quarta-feira." },
                          { author: "Sistema", time: "Há 2 dias", title: "Relatórios atualizados", text: "Os relatórios de frequência do mês de outubro já estão disponíveis para download." }
                        ].map((post, i) => (
                          <div key={i} className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
                            <div className="flex items-center gap-3 mb-3">
                              <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-xs font-bold text-gray-600">{post.author[0]}</div>
                              <div>
                                <p className="text-sm font-bold text-[#111]">{post.author}</p>
                                <p className="text-[11px] text-gray-400">{post.time}</p>
                              </div>
                            </div>
                            <h4 className="text-sm font-semibold text-[#111] mb-1">{post.title}</h4>
                            <p className="text-sm text-gray-600 leading-relaxed">{post.text}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeTab === "assistant" && (
                    <div className="p-6 md:p-8 h-full flex flex-col max-w-[700px] mx-auto">
                      <div className="mb-6">
                        <h2 className="text-2xl font-bold text-[#111] flex items-center gap-2">
                          <Sparkles size={20} className="text-[#F5C542]" /> Assistente
                        </h2>
                        <p className="text-sm text-gray-500 mt-1">Pesquise por alunos, turmas ou faça perguntas sobre a sua rotina.</p>
                      </div>
                      <div className="bg-white border border-gray-200 rounded-xl flex-1 p-5 flex flex-col gap-4 overflow-y-auto mb-4 shadow-sm">
                        <div className="flex gap-3 justify-end">
                          <div className="bg-[#111] text-white px-4 py-2.5 rounded-2xl rounded-tr-sm text-sm max-w-[80%]">
                            Quais alunos da turma 9ºA têm mais de 3 faltas este mês?
                          </div>
                          <div className="w-8 h-8 rounded-full bg-gray-200 shrink-0" />
                        </div>
                        <div className="flex gap-3">
                          <div className="w-8 h-8 rounded-full bg-[#F5C542] flex items-center justify-center shrink-0">
                            <Sparkles size={14} className="text-black" />
                          </div>
                          <div className="bg-gray-50 border border-gray-100 text-gray-800 px-4 py-3 rounded-2xl rounded-tl-sm text-sm max-w-[80%] leading-relaxed">
                            Analisando os registros de outubro... Encontrei <strong>3 alunos</strong> com mais de 3 ausências na turma 9ºA:
                            <ul className="list-disc ml-4 mt-2 font-medium">
                              <li>Lucas Silva (4 faltas)</li>
                              <li>Mariana Costa (5 faltas)</li>
                              <li>Pedro Alves (4 faltas)</li>
                            </ul>
                            <div className="mt-3 text-xs text-blue-600 font-medium cursor-pointer hover:underline">Gerar relatório de acompanhamento →</div>
                          </div>
                        </div>
                      </div>
                      <div className="bg-white border border-gray-200 rounded-xl p-2 flex items-center shadow-sm">
                        <input type="text" placeholder="Pergunte qualquer coisa..." className="flex-1 bg-transparent px-3 text-sm outline-none text-gray-700 placeholder:text-gray-400" />
                        <button className="w-10 h-10 bg-[#111] rounded-lg flex items-center justify-center text-white hover:bg-black transition-colors shrink-0">
                          <Send size={16} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
            
          </div>
        </div>
      </div>
    </section>
  );
}

// Componentes Auxiliares
function SidebarItem({ icon: Icon, label, active }) {
  return (
    <div className={`flex items-center gap-3 px-2 py-1.5 rounded-lg cursor-pointer transition-colors ${active ? "bg-gray-100 text-gray-900 font-medium" : "text-gray-600 hover:bg-gray-50"}`}>
      <Icon size={16} className={active ? "text-gray-900" : "text-gray-400"} />
      <span className="text-[13px]">{label}</span>
    </div>
  );
}

function MetricCard({ label, value, trend, trendUp }) {
  return (
    <div className="p-4 flex flex-col justify-between border-r border-gray-100 last:border-r-0">
      <div className="flex items-center gap-1 text-[12px] text-gray-500 truncate mb-2">{label} <Info size={12} className="text-gray-300" /></div>
      <div className="text-xl font-bold text-gray-900 mb-3">{value}</div>
      <div className="flex flex-col gap-1.5">
        <span className={`inline-flex items-center gap-0.5 w-fit px-1.5 py-0.5 rounded text-[10px] font-semibold bg-gray-100 text-gray-600`}>
          {trendUp ? <ArrowUpRight size={10} /> : <ArrowDownRight size={10} />} {trend}
        </span>
        <span className="text-[9px] text-gray-400">from last period</span>
      </div>
    </div>
  );
}