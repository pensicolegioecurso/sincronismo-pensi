import { useState } from "react";
import { ChevronRight, CheckCircle2, MonitorSmartphone, CalendarCheck, BellRing } from "lucide-react";
import { useOptionalThirdPartyContentConsent } from "../privacy/optionalThirdPartyContent";

export default function HowItWorks() {
  const [activeStep, setActiveStep] = useState(1);
  const allowExternalImages = useOptionalThirdPartyContentConsent();

  const steps = [
    {
      id: 1,
      title: "Entre no painel em segundos",
      desc: "Acesse com a sua conta e tenha uma visão geral da sua rotina. Esqueça senhas perdidas ou burocracias de acesso.",
      icon: MonitorSmartphone,
      cardTitle: "Login realizado",
      cardMsg: "Bem-vindo de volta, Professor.",
      cardDetail: "Sua agenda do dia já está sincronizada e pronta para ser consultada.",
      cardIcon: CheckCircle2,
      // Laptop/Setup (Sem pessoas)
      image: "https://images.unsplash.com/photo-1516321318423-f06f85e504b3?q=80&w=1000&auto=format&fit=crop", 
    },
    {
      id: 2,
      title: "Escolha a turma e a matéria",
      desc: "Todas as suas aulas organizadas para que você nunca entre em uma sala 'a frio'.",
      icon: CalendarCheck,
      cardTitle: "Aula Selecionada",
      cardMsg: "Turma 9ºA · Matemática",
      cardDetail: "O conteúdo do dia e a lista de alunos estão prontos para você.",
      cardIcon: CalendarCheck,
      // Sala de aula vazia
      image: "https://images.unsplash.com/photo-1509062522246-3755977927d7?q=80&w=1000&auto=format&fit=crop", 
    },
    {
      id: 3,
      title: "Registre a presença com um toque",
      desc: "Enquanto você dá a aula, o Sincronismo captura a presença. O check e as observações são entregues na hora.",
      icon: BellRing,
      cardTitle: "Check-in concluído",
      cardMsg: "Presença confirmada na turma 9ºA",
      cardDetail: "A chamada foi enviada automaticamente para a coordenação. Relatório em andamento.",
      cardIcon: CheckCircle2,
      // Mesa com materiais escolares / xícara e caderno (Sem pessoas)
      image: "https://images.unsplash.com/photo-1434030216411-0b793f4b4173?q=80&w=1000&auto=format&fit=crop", 
    },
  ];

  const currentData = steps.find((s) => s.id === activeStep);
  const CardIcon = currentData?.cardIcon;

  return (
    <section id="como-funciona" className="py-24 px-4 sm:px-6 bg-[#F9FAFB] font-sans flex flex-col items-center mt-[-120px]">
      <div className="w-full max-w-[1100px] mx-auto">
        
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-20 items-center">
          
          {/* Coluna Esquerda: Acordeão */}
          <div className="flex flex-col items-start">
            
            {/* Novo Título Maior */}
            <h2 className="text-[clamp(2.2rem,4.5vw,3.8rem)] font-bold leading-[1.05] tracking-tight text-[#111] mb-10">
              Esqueça a burocracia <br className="hidden sm:block" />
              de planilhas. <br className="hidden sm:block" />
              Sua rotina escolar <br className="hidden sm:block" />
              em um clique.
            </h2>

            <div className="flex flex-col gap-3 w-full mb-8">
              {steps.map((step) => {
                const isActive = activeStep === step.id;
                const Icon = step.icon;
                
                return (
                  <div
                    key={step.id}
                    onClick={() => setActiveStep(step.id)}
                    className={`rounded-2xl p-4 transition-all duration-200 cursor-pointer border ${
                      isActive 
                        ? "bg-white border-[#111] shadow-sm" 
                        : "bg-gray-100/50 border-transparent hover:bg-gray-100"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <Icon 
                          size={20} 
                          className={isActive ? "text-[#111]" : "text-gray-500"} 
                        />
                        <span className={`font-semibold text-[15px] ${isActive ? "text-[#111]" : "text-gray-500"}`}>
                          {step.title}
                        </span>
                      </div>
                      <ChevronRight 
                        size={18} 
                        className={`shrink-0 transition-transform duration-200 ${
                          isActive ? "text-[#111] rotate-90" : "text-gray-400"
                        }`} 
                      />
                    </div>
                    
                    {isActive && (
                      <div className="mt-3 pl-8 text-[14px] text-gray-500 leading-relaxed pr-4">
                        {step.desc}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <p className="text-sm text-gray-500 leading-relaxed max-w-[400px]">
              <strong className="text-[#111] font-bold">O Sincronismo</strong> reduz drasticamente o tempo gasto com burocracias, permitindo que você foque no que realmente importa: a sala de aula.
            </p>

          </div>

          {/* Coluna Direita: Imagem Dinâmica + Card Embaixo */}
          <div className="relative w-full h-[500px] lg:h-[550px] rounded-[24px] overflow-hidden shadow-xl bg-gray-200">
            
            {/* Imagens de Fundo (Todas sem pessoas) */}
            {steps.map((step) => (
              <div 
                key={step.id}
                className={`absolute inset-0 transition-opacity duration-500 ease-in-out ${
                  activeStep === step.id ? "opacity-100 z-10" : "opacity-0 z-0"
                }`}
              >
                {allowExternalImages && (
                  <img
                    src={step.image}
                    alt=""
                    className="w-full h-full object-cover grayscale opacity-60 mix-blend-multiply"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-gray-300 via-transparent to-transparent opacity-60" />
              </div>
            ))}

            {/* Card Flutuante na base */}
            <div className="absolute bottom-6 left-6 right-6 z-20 bg-white/95 backdrop-blur-md rounded-2xl p-5 shadow-2xl border border-white/50 transition-all duration-300">
              
              <div className="flex items-center gap-2 mb-4">
                <CardIcon size={18} className="text-[#111]" />
                <span className="text-sm font-bold text-[#111]">{currentData.cardTitle}</span>
              </div>

              <div className="bg-gray-50 border border-gray-100 text-gray-800 text-[14px] font-medium p-3.5 rounded-xl mb-4 shadow-sm">
                {currentData.cardMsg}
              </div>

              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-2 text-[11px] text-gray-500 font-medium w-fit">
                  <div className="w-5 h-5 bg-white border border-gray-200 rounded-full flex items-center justify-center text-[10px]">
                    {activeStep}
                  </div>
                  Etapa {activeStep} de 3
                </div>
                
                <p className="text-[13px] text-gray-500 leading-relaxed">
                  {currentData.cardDetail}
                </p>
              </div>

            </div>
          </div>

        </div>
      </div>
    </section>
  );
}