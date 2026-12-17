import { useEffect, useState } from "react";
import { ChevronRight, CheckCircle2, MonitorSmartphone, CalendarCheck, BellRing } from "lucide-react";
import comoFunciona1 from "../../assets/home/como-funciona-1.jpg";
import comoFunciona2 from "../../assets/home/como-funciona-2.jpg";
import comoFunciona3 from "../../assets/home/como-funciona-3.jpg";

const duration = 5000;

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
    image: comoFunciona1,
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
    image: comoFunciona2,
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
    image: comoFunciona3,
  },
];

export default function HowItWorks() {
  const [activeStep, setActiveStep] = useState(1);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const startedAt = performance.now();
    let animationFrame;

    const animate = (now) => {
      const elapsed = now - startedAt;
      setProgress(Math.min((elapsed / duration) * 100, 100));

      if (elapsed < duration) {
        animationFrame = requestAnimationFrame(animate);
      } else {
        setProgress(0);
        setActiveStep((current) => (current === steps.length ? 1 : current + 1));
      }
    };

    animationFrame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animationFrame);
  }, [activeStep]);

  const selectStep = (step) => {
    setProgress(0);
    setActiveStep(step);
  };

  const currentData = steps.find((s) => s.id === activeStep);
  const CardIcon = currentData?.cardIcon;

  return (
    <section id="como-funciona" className="mt-[-70px] px-4 pb-24 pt-10 sm:mt-[-120px] sm:px-6 sm:py-24 bg-[#F9FAFB] font-sans flex flex-col items-center">
      <div className="w-full max-w-[1100px] mx-auto">
        
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-20 items-center">
          
          {/* Coluna Esquerda: Acordeão */}
          <div className="flex flex-col items-center text-center sm:items-start sm:text-left">
            
            {/* Novo Título Maior */}
            <h2 className="mt-0 mb-10 text-[35.2px] font-bold leading-[1.05] tracking-tight text-[#111] sm:text-[clamp(2.2rem,4.5vw,3.8rem)]">
              Esqueça a burocracia <br className="hidden sm:block" />
              de planilhas. <br  />
              Sua rotina escolar <br className="hidden sm:block" />
              em um clique.
            </h2>

            <div className="flex flex-col gap-3 w-full mb-8 text-left">
              {steps.map((step) => {
                const isActive = activeStep === step.id;
                const Icon = step.icon;
                
                return (
                  <div
                    key={step.id}
                    onClick={() => selectStep(step.id)}
                    className={`rounded-2xl cursor-pointer transition-all duration-200 ${
                      isActive ? "p-[2px] shadow-sm" : "p-4 bg-gray-100/50 hover:bg-gray-100"
                    }`}
                    style={isActive ? {
                      background: `conic-gradient(from 0deg, #111 ${progress * 3.6}deg, #e5e7eb ${progress * 3.6}deg)`,
                    } : undefined}
                  >
                    <div className={isActive ? "rounded-[14px] bg-gray-100 p-4" : ""}>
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
                  </div>
                );
              })}
            </div>

         

          </div>

          {/* Coluna Direita: Imagem Dinâmica */}
          <div className="relative w-full h-[500px] lg:h-[550px] rounded-[24px] overflow-hidden shadow-xl bg-gray-200">
            
            {/* Imagens de Fundo (Todas sem pessoas) */}
            {steps.map((step) => (
              <div 
                key={step.id}
                className={`absolute inset-0 transition-opacity duration-500 ease-in-out ${
                  activeStep === step.id ? "opacity-100 z-10" : "opacity-0 z-0"
                }`}
              >
                <img
                  src={step.image}
                  alt=""
                  className="h-full w-full object-cover grayscale contrast-[1.05]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-gray-300 via-transparent to-transparent opacity-60" />
              </div>
            ))}

            <div className="absolute bottom-0 left-0 right-0 z-20 bg-gradient-to-t from-black/55 via-black/25 to-transparent px-6 pb-6 pt-16 text-white">
              <div className="flex items-center gap-2 mb-3">
                <CardIcon size={18} />
                <span className="text-sm font-bold">{currentData.cardTitle}</span>
              </div>
              <p className="text-[13px] leading-relaxed text-white/90">
                {currentData.cardDetail}
              </p>
              <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-white/70">
                Etapa {activeStep} de 3
              </p>
            </div>
          </div>

        </div>
      </div>
    </section>
  );
}