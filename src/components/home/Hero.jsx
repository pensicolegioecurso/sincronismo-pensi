import { useState, useEffect } from "react";
import { Mail, Users, BookOpen } from "lucide-react";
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
  onGoogleLogin,
  onRegister,
  imageLinks = {},
}) {
  const GoogleIcon = () => (
    <svg className="w-5 h-5" viewBox="0 0 24 24">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
    </svg>
  );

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
            onClick={onGoogleLogin}
            className="flex flex-1 items-center justify-center gap-3 bg-[#111] text-white px-6 py-3.5 rounded-xl font-semibold text-[15px] hover:bg-black transition-colors shadow-sm"
          >
            <GoogleIcon />
            Entrar com o Google
          </button>
          
          <button 
            onClick={onLogin} 
            className="flex flex-1 items-center justify-center gap-3 bg-white border border-gray-200 text-gray-800 px-6 py-3.5 rounded-xl font-semibold text-[15px] hover:bg-gray-50 transition-colors shadow-sm"
          >
            <Mail size={18} />
            Entrar com e-mail
          </button>
        </div>

        {/* Links inferiores */}
        <div className="text-[13px] text-gray-500 mb-10">
          Cadastre-se com e-mail. {" "}
          <button 
            onClick={onRegister} 
            className="font-medium text-[#111] hover:underline underline-offset-4"
          >
            Criar uma conta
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