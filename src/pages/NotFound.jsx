import "./NotFound.css";
import ErrorSphere from "../components/ErrorSphere";

function PopularPageLink({ href, icon, title, description }) {
  return (
    <a className="not-found-link" href={href}>
      <span className="not-found-link-icon" aria-hidden="true">
        {icon}
      </span>
      <span className="not-found-link-copy">
        <span className="not-found-link-title">{title}</span>
        <span className="not-found-link-description">{description}</span>
      </span>
      <svg
        aria-hidden="true"
        className="not-found-chevron"
        viewBox="0 0 20 20"
        fill="none"
      >
        <path d="m7.5 4.5 5.5 5.5-5.5 5.5" />
      </svg>
    </a>
  );
}

export default function NotFoundPage() {
  return (
    <main className="not-found-page">
      <div className="not-found-content">
        <ErrorSphere />

        <span className="not-found-badge">Erro 404</span>
        <h1>Esta página não existe.</h1>
        <p className="not-found-message">
          Verifique o endereço ou volte à página inicial.
        </p>

        <section className="not-found-popular" aria-labelledby="popular-title">
          <h2 id="popular-title">Páginas populares</h2>
          <div className="not-found-links">
            <PopularPageLink
              href="/"
              title="Página inicial"
              description="Volte para a página principal do Sincronismo"
              icon={
                <svg viewBox="0 0 24 24" fill="none">
                  <path d="m3.5 10 8.5-7 8.5 7v10.5h-6v-7h-5v7h-6V10Z" />
                </svg>
              }
            />
            <PopularPageLink
              href="/login"
              title="Entrar na plataforma"
              description="Acesse sua conta para continuar"
              icon={
                <svg viewBox="0 0 24 24" fill="none">
                  <path d="M14 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5" />
                  <path d="m10 16 4-4-4-4M14 12H3" />
                </svg>
              }
            />
          </div>
        </section>

        <a className="not-found-home-link" href="/">
          Ou volte à página inicial <span aria-hidden="true">→</span>
        </a>
      </div>
    </main>
  );
}
