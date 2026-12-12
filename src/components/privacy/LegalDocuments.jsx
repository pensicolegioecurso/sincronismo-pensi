import { useState } from "react";
import { ArrowLeft, Check, FileText } from "lucide-react";
import { LEGAL_VERSION } from "./legalVersion";
import BottomSheetShell from "../dashboard/BottomSheetShell";
import { solicitarNovaEscolhaConteudoExterno } from "./optionalThirdPartyContent";
import ErrorSphere from "../ErrorSphere";
import "../../pages/NotFound.css";

export { LEGAL_VERSION };

export function TermsConsentCheckbox({ checked, onChange, id = "legal-consent" }) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-start gap-3 text-sm leading-6 text-gray-700">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-1 h-4 w-4 shrink-0 accent-black"
      />
      <span>
        Li e aceito os{" "}
        <a href="/termos" target="_blank" rel="noreferrer" className="font-semibold text-gray-950 underline underline-offset-2">
          Termos de Uso
        </a>{" "}
        e declaro que li a{" "}
        <a href="/privacidade" target="_blank" rel="noreferrer" className="font-semibold text-gray-950 underline underline-offset-2">
          Política de Privacidade
        </a>.
      </span>
    </label>
  );
}

function LegalSections({ type }) {
  if (type === "termos") {
    return (
      <>
        <section>
          <h2>1. Sobre a plataforma</h2>
          <p>O Sincronismo Pensi é uma plataforma de apoio à organização e consulta de sincronismos, planejamentos, turmas e informações relacionadas aos painéis escolares. As funcionalidades disponíveis dependem do perfil e das permissões associados à conta.</p>
        </section>
        <section>
          <h2>2. Acesso e conta</h2>
          <p>O acesso é feito por autenticação com e-mail e senha ou por uma conta Google vinculada. O cadastro próprio solicita CPF previamente cadastrado pela administração e informações de perfil, como nome, disciplinas, unidades, séries e turmas. O acesso aos painéis e aos dados é condicionado às permissões existentes na plataforma.</p>
          <p>O registro de aceitação destes Termos de Uso é associado à conta, com data e hora e versão do documento.</p>
        </section>
        <section>
          <h2>3. Uso das funcionalidades</h2>
          <p>A plataforma permite consultar e organizar informações de planejamento, registrar informações pedagógicas e utilizar os recursos de comunicação e notificações disponíveis conforme o perfil. As ações e os dados que cada pessoa pode consultar ou alterar são limitados pelas permissões configuradas para a conta.</p>
        </section>
        <section>
          <h2>4. Acesso, desativação e exclusão</h2>
          <p>Conforme o processo atualmente informado pelo Pensi, a exclusão de conta ou a desativação do acesso é realizada pelo Admin ou pelo Núcleo. Para solicitar atendimento relacionado à conta, escreva para <a href="mailto:faleconosco@pensi.com.br">faleconosco@pensi.com.br</a>.</p>
        </section>
        <section>
          <h2>5. Alterações e contato</h2>
          <p>Estes Termos podem ser atualizados. Quando uma nova versão exigir nova aceitação, ela será apresentada no acesso à plataforma. Dúvidas sobre estes Termos podem ser enviadas para <a href="mailto:faleconosco@pensi.com.br">faleconosco@pensi.com.br</a>.</p>
        </section>
      </>
    );
  }

  return (
    <>
      <section>
        <h2>1. Quem trata os dados</h2>
        <p>Esta política descreve o tratamento de dados na plataforma Sincronismo Pensi. O controlador é identificado nesta política como Pensi. Para dúvidas ou solicitações sobre dados pessoais, use <a href="mailto:faleconosco@pensi.com.br">faleconosco@pensi.com.br</a>.</p>
      </section>
      <section>
        <h2>2. Dados tratados e para que são usados</h2>
        <ul>
          <li><strong>Conta e autenticação:</strong> e-mail, nome e credenciais de autenticação, para criar e proteger o acesso. Senhas são tratadas pelo Firebase Authentication e não são gravadas no documento de perfil do Firestore.</li>
          <li><strong>Perfil e vínculos:</strong> CPF vinculado, disciplinas, unidades, séries, turmas, cargos, permissões e preferências, para identificar o perfil e disponibilizar as funcionalidades correspondentes.</li>
          <li><strong>Uso da plataforma:</strong> registros pedagógicos, justificativas, comentários, mensagens diretas e notificações, para operar os recursos de planejamento, comunicação e gestão disponíveis.</li>
          <li><strong>Consentimento:</strong> versão dos Termos aceita e data/hora da aceitação, para manter o registro da decisão.</li>
          <li><strong>Segurança:</strong> dados técnicos enviados durante a autenticação e os desafios antiautomação do Cloudflare Turnstile, para verificar solicitações e proteger o acesso.</li>
        </ul>
      </section>
      <section>
        <h2>3. Serviços utilizados e armazenamento</h2>
        <p>A aplicação utiliza Firebase Authentication e Cloud Firestore, serviços do Google, para autenticação e armazenamento dos dados da plataforma. Algumas telas consultam planilhas do Google Sheets ou relatórios via Google Apps Script. O Cloudflare Turnstile é utilizado em verificações de segurança. Esses serviços recebem os dados necessários às respectivas funções e estão sujeitos às políticas de seus fornecedores.</p>
        <p>Imagens decorativas hospedadas no Unsplash são conteúdo opcional: não são solicitadas antes da sua permissão. Sua escolha fica salva no armazenamento local do navegador. O projeto não carrega ferramentas de publicidade ou análise de navegação nem fontes externas.</p>
        <p>O aplicativo também mantém dados técnicos e caches no armazenamento do navegador/dispositivo para funcionamento e desempenho.</p>
      </section>
      <section>
        <h2>4. Acesso e compartilhamento</h2>
        <p>Os dados da plataforma podem ser acessados por pessoas autorizadas de acordo com seus cargos, unidades e permissões. Informações de perfil e conteúdo de comunicação podem ser apresentados a outras pessoas autorizadas quando isso é necessário para as funcionalidades usadas. Os dados também são processados pelos fornecedores técnicos citados acima para prestar seus serviços.</p>
      </section>
      <section>
        <h2>5. Retenção e exclusão</h2>
        <p>Não foi informado um prazo fixo de retenção. Atualmente, a exclusão de conta ou a desativação do acesso é realizada pelo Admin ou pelo Núcleo. O prazo de retenção após essas ações, inclusive em cópias de segurança dos fornecedores, não está definido nesta política. Para solicitar atendimento, escreva para <a href="mailto:faleconosco@pensi.com.br">faleconosco@pensi.com.br</a>.</p>
      </section>
      <section>
        <h2>6. Seus direitos e exportação</h2>
        <p>Você pode solicitar confirmação e acesso aos dados pessoais, correção de dados incompletos ou desatualizados e atendimento aos demais direitos previstos na legislação aplicável pelo e-mail <a href="mailto:faleconosco@pensi.com.br">faleconosco@pensi.com.br</a>. Em Configurações, é possível baixar uma cópia dos dados associados à sua conta, incluindo perfil, notificações, registros pedagógicos, solicitações de vínculo, contato e conversas diretas. A preferência para carregar imagens externas opcionais pode ser revista nesta página. A exclusão ou desativação da conta é feita pelo Admin ou pelo Núcleo.</p>
      </section>
      <section>
        <h2>7. Atualizações e contato</h2>
        <p>Esta política pode ser atualizada para refletir mudanças na plataforma ou no tratamento de dados. Dúvidas e solicitações relacionadas à privacidade podem ser enviadas para <a href="mailto:faleconosco@pensi.com.br">faleconosco@pensi.com.br</a>.</p>
      </section>
    </>
  );
}

export function LegalDocumentPage({ type, onBack }) {
  const isTerms = type === "termos";
  const title = isTerms ? "Termos de Uso" : "Política de Privacidade";
  const otherDocument = isTerms
    ? { href: "/privacidade", label: "Política de Privacidade" }
    : { href: "/termos", label: "Termos de Uso" };
  const [erroPreferencia, setErroPreferencia] = useState("");

  function reverPreferenciaDeConteudo() {
    setErroPreferencia("");
    if (!solicitarNovaEscolhaConteudoExterno()) {
      setErroPreferencia("Não foi possível remover a preferência salva neste navegador.");
    }
  }

  return (
    <main className="not-found-page legal-document-page">
      <div className="not-found-content legal-document-content">
        <button type="button" onClick={onBack} className="not-found-home-link legal-document-back">
          <ArrowLeft size={16} aria-hidden="true" />
          Voltar e sair
        </button>
        <ErrorSphere />
        <span className="not-found-badge">Acesso à plataforma</span>
        <h1>{title}</h1>
        <p className="not-found-message">Informações sobre o uso da plataforma e o tratamento dos seus dados.</p>
        <p className="legal-document-version">Versão {LEGAL_VERSION}</p>

        <article className="legal-document-article">
          <LegalSections type={type} />
        </article>

        <nav aria-label="Links de privacidade" className="legal-document-actions">
          <a href="mailto:faleconosco@pensi.com.br" className="access-denied-login">
            Falar com o Pensi
          </a>
          <a href={otherDocument.href} className="legal-document-other">
            {otherDocument.label}
          </a>
        </nav>
        <div className="legal-document-preferences">
          <button type="button" onClick={reverPreferenciaDeConteudo}>
            Rever preferência de conteúdo externo
          </button>
          {erroPreferencia && <p role="alert" className="mt-2 text-sm font-semibold text-rose-700">{erroPreferencia}</p>}
        </div>
      </div>
    </main>
  );
}

export default function TermsAcceptanceGate({ onAccept, onLogout }) {
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [logoutError, setLogoutError] = useState("");

  const accept = async () => {
    if (!checked || saving) return;
    setSaving(true);
    setError("");
    try {
      const result = await onAccept();
      if (result?.ok === false) throw new Error(result.message || "Não foi possível registrar sua aceitação.");
    } catch (acceptError) {
      console.error("Erro ao registrar aceitação dos termos:", acceptError);
      setError(acceptError.message || "Não foi possível registrar sua aceitação.");
    } finally {
      setSaving(false);
    }
  };

  const logout = async () => {
    setLogoutError("");
    try {
      const result = await onLogout();
      if (result?.ok === false) setLogoutError(result.message || "Não foi possível sair da conta.");
    } catch (logoutFailure) {
      console.error("Erro ao sair antes de aceitar os termos:", logoutFailure);
      setLogoutError(logoutFailure.message || "Não foi possível sair da conta.");
    }
  };

  return (
    <BottomSheetShell
      title="Antes de continuar"
      description={`Primeiro acesso · os termos aceitos serão registrados com data, hora e versão ${LEGAL_VERSION}.`}
      icon={FileText}
      dismissible={false}
      maxWidth="max-w-2xl"
      contentClassName="px-5 py-4 sm:px-7"
      footer={(
        <div>
          {(error || logoutError) && <p role="alert" className="mb-3 text-sm font-semibold text-rose-700">{error || logoutError}</p>}
          <TermsConsentCheckbox checked={checked} onChange={setChecked} id="first-access-legal-consent" />
          <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={logout} disabled={saving} className="min-h-11 rounded-full border border-gray-200 px-5 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-50">
              Voltar e sair
            </button>
            <button type="button" onClick={accept} disabled={!checked || saving} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-gray-950 px-5 text-sm font-bold text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-40">
              <Check size={16} /> {saving ? "Registrando..." : "Aceitar e continuar"}
            </button>
          </div>
        </div>
      )}
    >
      <p className="mb-4 text-sm leading-6 text-gray-600">Leia os documentos sobre o uso da plataforma e o tratamento dos seus dados.</p>
      <div className="max-h-[42dvh] space-y-5 overflow-y-auto pr-2 text-sm leading-6 text-gray-700 [&_h3]:mb-2 [&_h3]:text-base [&_h3]:font-bold [&_h3]:text-gray-950 [&_h2]:mb-2 [&_h2]:font-bold [&_h2]:text-gray-950 [&_li]:ml-5 [&_li]:list-disc [&_li+li]:mt-2 [&_p+p]:mt-3 [&_a]:font-semibold [&_a]:underline">
        <section>
          <h3>Termos de Uso</h3>
          <LegalSections type="termos" />
        </section>
        <section className="border-t border-gray-200 pt-4">
          <h3>Política de Privacidade</h3>
          <LegalSections type="privacidade" />
        </section>
      </div>
      <p className="mt-4 text-sm leading-6">
        <a href="/termos" target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-2">Abrir Termos de Uso</a>
        {" · "}
        <a href="/privacidade" target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-2">Abrir Política de Privacidade</a>
      </p>
    </BottomSheetShell>
  );
}
