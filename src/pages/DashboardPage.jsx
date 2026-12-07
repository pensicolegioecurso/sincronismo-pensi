// Arquivo: src/pages/DashboardPage.jsx
import { useState, useEffect } from "react";
import { useAuth } from "../hooks/useAuth";
import DashboardNavbar from "../components/dashboard/DashboardNavbar";
import ProfileModal from "../components/ProfileModal";
import AdminOverview from "../components/dashboard/AdminOverview";
import AdminUsers from "../components/dashboard/AdminUsers";
import TurmasAdmin from "../components/dashboard/TurmasAdmin";
import DirecaoCalendario from "../components/dashboard/DirecaoCalendario";
import StartTab from "../components/dashboard/StartTab";
import FeedTab from "../components/dashboard/FeedTab";
import TeacherProfileModal from "../components/dashboard/TeacherProfileModal";
import DirectMessagesModal from "../components/dashboard/DirectMessagesModal";
import AffiliationRequestsControl from "../components/dashboard/AffiliationRequestsControl";
import { Eye, EyeOff } from "lucide-react";
import { arrayUnion, doc, updateDoc } from "firebase/firestore";
import { db } from "../services/firebase";

const DIRECTION_ROLES = ["diretor", "direcao", "coordenador"];
const ADMIN_MANAGER_ROLES = ["admin", "nucleo", "regional"];

function SecaoComVisibilidade({ titulo, visivel, aoAlternar, children }) {
  if (!visivel) {
    return (
      <section className="min-h-[65vh] animate-fade-in">
        <header className="mb-7 flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-gray-200 bg-white px-5 py-4 shadow-sm sm:px-7">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-gray-400">Painel</p>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-gray-900">{titulo}</h1>
          </div>
          <button type="button" onClick={aoAlternar} className="inline-flex items-center gap-2 rounded-full bg-black px-5 py-3 text-sm font-bold text-white transition hover:bg-gray-800" aria-pressed="false">
            <Eye size={17} /> Exibir dados
          </button>
        </header>
        <div className="mx-auto max-w-5xl space-y-5 px-1 animate-pulse" aria-hidden="true">
          <div className="h-40 rounded-[28px] border border-gray-100 bg-white" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((item) => <div key={item} className="h-36 rounded-[26px] border border-gray-100 bg-white" />)}
          </div>
        </div>
        <p className="mt-5 text-center text-xs font-medium text-gray-500">A estrutura está pronta. Os dados só serão consultados quando você os exibir.</p>
      </section>
    );
  }

  return (
    <section>
      <div className="mb-3 flex justify-end">
        <button type="button" onClick={aoAlternar} className="inline-flex items-center gap-2 rounded-full border border-gray-200 bg-white px-4 py-2 text-xs font-bold text-gray-600 shadow-sm transition hover:bg-gray-50" aria-pressed="true" title={`Ocultar ${titulo}`}>
          <Eye size={16} /> Ocultar dados
        </button>
      </div>
      {children}
    </section>
  );
}

export default function DashboardPage({ onNavigate, perfilAtivo }) {
  const { user, logout } = useAuth();
  const isTeacher = perfilAtivo === "professor";

  const [activeTab, setActiveTab] = useState(isTeacher ? "inicio" : "dashboard");
  const [profileOpen, setProfileOpen] = useState(false);
  const [teacherProfile, setTeacherProfile] = useState(null);
  const [directOpen, setDirectOpen] = useState(false);
  const [directTarget, setDirectTarget] = useState(null);
  const [reportRequestPending, setReportRequestPending] = useState(false);
  const [atalhosInicio, setAtalhosInicio] = useState([]);
  const [atalhosPessoa, setAtalhosPessoa] = useState([]);
  const [atalhosEntidade, setAtalhosEntidade] = useState([]);
  const [secoesVisiveis, setSecoesVisiveis] = useState({});
  const abrirDirects = (contacto = null) => {
    setProfileOpen(false);
    setTeacherProfile(null);
    setDirectTarget(contacto);
    setDirectOpen(true);
  };
  const abrirRelatorios = () => {
    setActiveTab("dashboard");
    setReportRequestPending(true);
  };
  const handleNavigate = (card) => {
    if (!card) return;

    onNavigate(
      "calendar",
      card.key || card.disciplinaKey,
      card.ano || "2026",
      card.unidade,
      card.turma,
      perfilAtivo
    );
  };

  useEffect(() => {
    setActiveTab(isTeacher ? "inicio" : "dashboard");
  }, [perfilAtivo, isTeacher]);

  useEffect(() => {
    setSecoesVisiveis({});
  }, [user?.uid, perfilAtivo]);

  useEffect(() => {
    setAtalhosInicio(user?.atalhosInicio || []);
    setAtalhosPessoa(user?.atalhosPessoa || []);
    setAtalhosEntidade(user?.atalhosEntidade || []);
  }, [user?.uid, user?.atalhosInicio, user?.atalhosPessoa, user?.atalhosEntidade]);

  const adicionarAtalhoPessoa = async (profile) => {
    if (!user?.uid || !profile?.id || profile.id === user.uid) return;
    const atalho = {
      id: profile.id,
      nome: profile.nome || "Professor",
      email: profile.email || "",
      unidade: profile.unidade || "",
      turmas: profile.turmas || "",
      disciplinas: profile.disciplinas || [],
      unidadesInativas: profile.unidadesInativas || [],
      turmasInativas: profile.turmasInativas || [],
      criadoEm: profile.criadoEm || null,
    };
    try {
      await updateDoc(doc(db, "users", user.uid), { atalhosPessoa: arrayUnion(atalho) });
      setAtalhosPessoa((atuais) => atuais.some((item) => item.id === atalho.id) ? atuais : [...atuais, atalho]);
    } catch (error) {
      console.error("Erro ao adicionar atalho de pessoa:", error);
    }
  };

  const isAdmin = perfilAtivo === "admin";
  const isNucleo = perfilAtivo === "nucleo";
  const isRegional = perfilAtivo === "regional";
  const isDirection = DIRECTION_ROLES.includes(perfilAtivo);
  const isManager = ADMIN_MANAGER_ROLES.includes(perfilAtivo) || isDirection;
  const podeConfigurar = isAdmin || isNucleo;
  const alternarVisibilidade = (secao) => setSecoesVisiveis((atuais) => ({ ...atuais, [secao]: !atuais[secao] }));
  const renderSecao = (chave, titulo, conteudo) => (
    <SecaoComVisibilidade titulo={titulo} visivel={Boolean(secoesVisiveis[chave])} aoAlternar={() => alternarVisibilidade(chave)}>
      {conteudo}
    </SecaoComVisibilidade>
  );

  let unidadesEscopo = null;
  let unidadeFoco = null;

  if (isRegional) {
    unidadesEscopo = user?.unidadesComando || [];
  } else if (isDirection) {
    unidadesEscopo = (user?.unidade || "")
      .split(",")
      .map((u) => u.trim())
      .filter(Boolean);
    unidadeFoco = unidadesEscopo[0] || null;
  } else if (isTeacher) {
    unidadeFoco = user?.unidade?.split(",")[0]?.trim() || null;
  }

  return (
    <div className="min-h-screen bg-[#f3f4f6] flex flex-col font-sans text-gray-800 relative pb-28">
      <main className="relative z-10 flex-1 w-full max-w-[1100px] mx-auto px-4 pt-4">
        {isManager && activeTab === "dashboard" && (
          <AdminOverview
            unidadeFoco={unidadeFoco}
            unidadesEscopo={unidadesEscopo}
            cargoUsuario={perfilAtivo}
            currentUser={user}
            onProfileOpen={(profile) => profile?.id ? setTeacherProfile(profile) : setProfileOpen(true)}
            onDirects={isAdmin ? undefined : () => abrirDirects()}
            solicitacoesVinculo={(isAdmin || isNucleo) ? <AffiliationRequestsControl user={user} /> : null}
            atalhosInicio={atalhosInicio}
            atalhosPessoa={atalhosPessoa}
            atalhosEntidade={atalhosEntidade}
            onNavigate={handleNavigate}
            reportRequestPending={reportRequestPending}
            onReportRequestHandled={() => setReportRequestPending(false)}
          />
        )}

        {isManager && activeTab === "usuarios" && (
          <AdminUsers
            unidadesEscopo={unidadesEscopo}
            perfilAtivo={perfilAtivo}
            currentUser={user}
            onProfileOpen={(profile) => profile?.id ? setTeacherProfile(profile) : setProfileOpen(true)}
            onDirects={() => abrirDirects()}
            onReports={abrirRelatorios}
          />
        )}

        {podeConfigurar && activeTab === "turmas" && (
          renderSecao("turmas", "Turmas", <TurmasAdmin
            perfilAtivo={perfilAtivo}
            unidadeFoco={unidadeFoco}
            unidadesEscopo={unidadesEscopo}
          />)
        )}

        {isDirection && !podeConfigurar && activeTab === "calendario" && (
          renderSecao("calendario", "Calendário", <DirecaoCalendario perfilAtivo={perfilAtivo} />)
        )}

        {isTeacher && activeTab === "inicio" && (
          <StartTab
            onNavigate={handleNavigate}
            onDirects={() => abrirDirects()}
            onOpenProfile={() => setProfileOpen(true)}
            onOpenTab={setActiveTab}
            atalhosInicio={atalhosInicio}
            atalhosPessoa={atalhosPessoa}
            atalhosEntidade={atalhosEntidade}
            onOpenPerson={(profile) => setTeacherProfile(profile)}
          />
        )}

        {activeTab === "feed" && (
          <FeedTab
            user={user}
            perfilAtivo={perfilAtivo}
            unidadeFoco={unidadeFoco}
            unidadesEscopo={unidadesEscopo}
            onProfileOpen={(profile) => profile?.id ? setTeacherProfile(profile) : setProfileOpen(true)}
            onDirects={() => abrirDirects()}
            onReports={isManager ? abrirRelatorios : undefined}
          />
        )}
      </main>

      <DashboardNavbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onProfileOpen={() => setProfileOpen(true)}
        logout={logout}
        isAdmin={isAdmin}
        isNucleo={isNucleo}
        isDirecao={isRegional || isDirection}
        perfilAtivo={{ cargo: perfilAtivo }}
        unidadesEscopo={unidadesEscopo}
        onNavigate={handleNavigate}
        user={{ ...user, atalhosPessoa, atalhosEntidade }}
        onShortcutsChange={setAtalhosInicio}
        onPersonShortcutsChange={setAtalhosPessoa}
        onEntityShortcutsChange={setAtalhosEntidade}
      />

      <ProfileModal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
      />
      {teacherProfile && (
        <TeacherProfileModal user={teacherProfile} onClose={() => setTeacherProfile(null)} onDirectMessage={!isAdmin && teacherProfile.id !== user?.uid ? abrirDirects : undefined} onAddShortcut={teacherProfile.id !== user?.uid ? adicionarAtalhoPessoa : undefined} />
      )}
      {directOpen && <DirectMessagesModal user={user} perfilAtivo={perfilAtivo} initialContact={directTarget} onClose={() => { setDirectOpen(false); setDirectTarget(null); }} />}
    </div>
  );
}
