import { useState, useEffect } from "react";
import { LogIn, Users, BookOpen, UserPlus } from "lucide-react";
import salta from "../../assets/home/salta.png";
import agendaedu from "../../assets/home/agendaedu.png";
import atlas from "../../assets/home/atlas.png";

const AnalogClock = () => {
  const [time, setTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const seconds = time.getSeconds();
  const minutes = time.getMinutes();
  const hours = time.getHours();

  const secondAngle = seconds * 6;
  const minuteAngle = minutes * 6 + seconds * 0.1;
  const hourAngle = (hours % 12) * 30 + minutes * 0.5;

  return (
    <div className="relative w-10 h-10 bg-white rounded-full border border-gray-200 shadow-sm flex items-center justify-center shrink-0">
      {[...Array(12)].map((_, i) => (
        <div key={i} className="absolute w-full h-full flex justify-center py-0.5" style={{ transform: `rotate(${i * 30}deg)` }}>
          <div className={`w-0.5 h-1 rounded-full ${i % 3 === 0 ? "bg-gray-400" : "bg-gray-300"}`} />
        </div>
      ))}
      <div className="absolute w-1 h-2.5 bg-gray-800 rounded-full origin-bottom" style={{ transform: `translateY(-50%) rotate(${hourAngle}deg)`, bottom: "50%" }} />
      <div className="absolute w-[2px] h-3.5 bg-gray-800 rounded-full origin-bottom" style={{ transform: `translateY(-50%) rotate(${minuteAngle}deg)`, bottom: "50%" }} />
      <div className="absolute w-[1px] h-4 bg-orange-500 rounded-full origin-bottom" style={{ transform: `translateY(-50%) rotate(${secondAngle}deg)`, bottom: "50%" }} />
      <div className="absolute w-1.5 h-1.5 bg-gray-800 rounded-full z-10 border-2 border-white" />
    </div>
  );
};

export default function Hero({
  onLogin,
  onRegister,
  imageLinks = {},
}) {
  return (
    <div className="min-h-0 bg-[#F9FAFB] pt-[120px] pb-16 font-sans flex flex-col items-center overflow-hidden md:min-h-screen">
      
      <section className="w-full max-w-[900px] mx-auto flex flex-col items-center justify-center pt-12 pb-16 text-center px-4 md:pb-24">
        
        {/* Título Gigante */}
        <h1 className="text-[clamp(2.5rem,5vw,4.5rem)] font-bold leading-[1.15] tracking-tight text-[#111111] mb-6">
          Por uma{" "}
          <span className="inline-flex items-center justify-center bg-gray-200 text-gray-800 rounded-2xl px-4 py-1 align-middle -translate-y-2 mx-1 shadow-sm">
            <BookOpen size={32} strokeWidth={2} />
          </span>{" "}
          escola <br className="hidden md:block" />
          cada vez {" "}
          <span className="inline-flex items-center justify-center bg-gray-200 text-gray-800 rounded-2xl px-4 py-1 align-middle -translate-y-2 mx-1 shadow-sm">
            <Users size={32} strokeWidth={2} />
          </span>{" "}
          mais{" "}
          
          {/* Card do Relógio Animado (GMT-3) */}
          <span className="inline-flex items-center gap-2.5 bg-gray-100 rounded-2xl p-1.5 pl-2 pr-4 align-middle -translate-y-2 mx-1 shadow-sm border border-gray-200">
            <AnalogClock />
            <span className="text-[13px] font-bold text-gray-500 tracking-wider">GMT-3</span>
          </span>
          
          <br className="hidden md:block" /> 
          sincronizada.
        </h1>

        {/* Subtítulo */}
        <p className="text-gray-500 text-[15px] md:text-base max-w-[500px] mb-10 leading-relaxed">
          Suas aulas em um só lugar! Entre na sua conta clicando em um dos botões abaixo.
        </p>

        {/* Botões lado a lado */}
        <div className="flex flex-col sm:flex-row gap-3 w-full justify-center max-w-[500px] mb-6">
          <button 
            onClick={onRegister}
            className="flex flex-1 items-center justify-center gap-3 bg-[#111] text-white px-6 py-3.5 rounded-xl font-semibold text-[15px] hover:bg-black transition-colors shadow-sm"
          >
            <UserPlus size={18} />
            Criar conta
          </button>
          
          <button 
            onClick={onLogin} 
            className="flex flex-1 items-center justify-center gap-3 bg-white border border-gray-200 text-gray-800 px-6 py-3.5 rounded-xl font-semibold text-[15px] hover:bg-gray-50 transition-colors shadow-sm"
          >
            <LogIn size={18} />
            Entrar na conta
          </button>
        </div>

        

        {/* 3 Ícones de Acesso Rápido (Sem cards, soltos) */}
        <div className="flex items-center justify-center gap-6">
          {[
            { id: "salta", src: salta, alt: "Salta", maxWidth: "88px", title: "Professores" },
            { id: "atlas", src: atlas, alt: "Atlas", maxWidth: "77px", title: "Diretores" },
            { id: "agendaedu", src: agendaedu, alt: "Agenda Edu", maxWidth: "95px", title: "Orientadores" },
          ].map((image) => {
            const href = imageLinks[image.id];
            const content = (
              <img
                src={image.src}
                alt={image.alt}
                className="h-8 w-auto object-contain"
                style={{ maxWidth: image.maxWidth }}
              />
            );

            return href ? (
              <a
                key={image.id}
                href={href}
                target={href.startsWith("http") ? "_blank" : undefined}
                rel={href.startsWith("http") ? "noopener noreferrer" : undefined}
                className="p-2 text-gray-400 hover:text-[#111] transition-colors"
                title={image.title}
                aria-label={image.title}
              >
                {content}
              </a>
            ) : (
              <span
                key={image.id}
                className="p-2 text-gray-400"
                title={image.title}
              >
                {content}
              </span>
            );
          })}
        </div>
        
      </section>

    </div>
  );
}