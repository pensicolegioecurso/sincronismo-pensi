import Hero from "../components/home/Hero";
import HowItWorks from "../components/home/HowItWorks";
import FeaturesShowcase from "../components/home/FeaturesShowcase";
import AppDownload from "../components/home/AppDownload";
import FAQ from "../components/home/FAQ";
import Footer from "../components/home/Footer";
import ScrollToTop from "../components/ScrollToTop";
import Reveal from "../utils/Reveal";

export default function Home({ onLogin, onRegister }) {
  return (
    <div className="min-h-screen bg-[#F9FAFB] text-[#111] font-sans selection:bg-[#F5C542] selection:text-black overflow-x-hidden">
      <Hero onLogin={onLogin} onRegister={onRegister} />

      <Reveal delay={100}>
        <HowItWorks />
      </Reveal>

      <Reveal delay={100}>
        <FeaturesShowcase />
      </Reveal>

      <Reveal delay={100}>
        <AppDownload />
      </Reveal>

      <Reveal delay={100}>
        <FAQ onLogin={onLogin} />
      </Reveal>

      <Reveal>
        <Footer onLogin={onLogin} onRegister={onRegister} />
      </Reveal>

      <ScrollToTop />
    </div>
  );
}