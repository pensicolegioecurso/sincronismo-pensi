import { useState } from "react";
import { ArrowLeft, Shield, GraduationCap, Building2, UserCog } from "lucide-react";
import ErrorSphere from "./ErrorSphere";
import "./SeletorCargo.css";

export default function SeletorCargo({ cargos, onSelect, onBack }) {
  const [closing, setClosing] = useState(false);
  const [cargoSelecionado, setCargoSelecionado] = useState(null);
  const [erroSaida, setErroSaida] = useState("");
  const selecionar = (cargo) => {
    if (closing) return;
    setCargoSelecionado(cargo);
    setClosing(true);
    window.setTimeout(() => onSelect(cargo), 180);
  };
  const voltarESair = () => {
    if (closing) return;
    setErroSaida("");
    setClosing(true);
    window.setTimeout(async () => {
      try {
        const resultado = await onBack?.();
        if (resultado?.ok === false) {
          setClosing(false);
          setErroSaida(resultado.message || "Não foi possível sair da conta. Tente novamente.");
        }
      } catch (error) {
        console.error("Erro ao sair da seleção de perfil:", error);
        setClosing(false);
        setErroSaida("Não foi possível sair da conta. Tente novamente.");
      }
    }, 180);
  };
  const obterIcone = (cargo) => {
    switch (cargo) {
      case "admin":
      case "regional":
      case "nucleo":
        return Shield;
      case "diretor":
      case "direcao":
      case "coordenador":
        return GraduationCap;
      case "professor":
        return Building2;
      default:
        return UserCog;
    }
  };

  const obterNome = (cargo) => {
    const nomes = {
      admin: "Administrador",
      regional: "Regional",
      nucleo: "Núcleo",
      diretor: "Diretor",
      direcao: "Direção",
      coordenador: "Coordenador",
      professor: "Professor",
    };
    return nomes[cargo] || cargo;
  };

  return (
    <main className={`role-picker-page ${closing ? "is-closing" : ""}`}>
      <section
        className="role-picker-content"
        aria-labelledby="role-picker-title"
        aria-describedby="role-picker-description"
      >
        <button
          type="button"
          onClick={voltarESair}
          disabled={closing}
          className="role-picker-back"
        >
          <ArrowLeft size={17} strokeWidth={1.8} />
          <span>Voltar e sair</span>
        </button>
        {erroSaida && <p role="alert" className="role-picker-error">{erroSaida}</p>}
        <ErrorSphere />
        <span className="role-picker-badge">Acesso à plataforma</span>
        <h1 id="role-picker-title">Escolha seu perfil</h1>
        <p id="role-picker-description" className="role-picker-description">
          Você tem mais de um tipo de permissão. Selecione qual painel deseja
          acessar.
        </p>

        <div className="role-picker-options">
          {cargos.map((cargo) => {
            const Icon = obterIcone(cargo);
            return (
              <button
                key={cargo}
                type="button"
                onClick={() => selecionar(cargo)}
                disabled={closing}
                aria-pressed={cargoSelecionado === cargo}
                className={`role-picker-option ${cargoSelecionado === cargo ? "is-selected" : ""}`}
              >
                <span className="role-picker-option-main">
                  <span className="role-picker-option-icon" aria-hidden="true">
                    <Icon size={20} strokeWidth={2} />
                  </span>
                  <span className="role-picker-option-label">
                    {obterNome(cargo)}
                  </span>
                </span>
                <svg
                  aria-hidden="true"
                  className="role-picker-chevron"
                  viewBox="0 0 20 20"
                  fill="none"
                >
                  <path d="m7.5 4.5 5.5 5.5-5.5 5.5" />
                </svg>
              </button>
            );
          })}
        </div>
      </section>
    </main>
  );
}
