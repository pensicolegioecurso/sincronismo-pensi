import { useState, useEffect, useMemo } from "react";
import { collection, getDocs, doc, updateDoc, deleteDoc } from "firebase/firestore";

import { db } from "../../services/firebase";
import { useTurmas } from "../../hooks/useTurmas";
import { useUnidades } from "../../hooks/useUnidades";
import { useCalendario } from "../../hooks/useCalendario";
import { obterDataAtual, obterLimiteDePendencias, dataLocalString } from "../../config/dataAtual";
import { parseTurmasPorUnidade } from "../../utils/turmas";

import UsersHeader from "./users/UsersHeader";
import UsersList from "./users/UsersList";
import UsersPagination from "./users/UsersPagination";

import StatusModal from "./users/StatusModal";
import PermissionsModal from "./users/PermissionsModal";
import SubjectsModal from "./users/SubjectsModal";
import DeleteModal from "./users/DeleteModal";
import CadastrarUsuario from "./users/CadastrarUsuario";
import TeacherProfileModal from "./TeacherProfileModal";
import { ChatModal } from "../../features/chat/components/ChatModal";
import { useChatModal } from "../../features/chat/hooks/useChatModal";

const POR_PAGINA = 10;

function normalizarTexto(texto) {
  return String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function obterUnidades(usuario) {
  const unidade = Array.isArray(usuario.unidade) ? usuario.unidade : String(usuario.unidade || "").split(",");
  return [
    ...new Set(
      [...unidade, ...(usuario.unidadesComando || [])].map((u) => String(u).trim()).filter(Boolean)
    ),
  ];
}

function dataParaMs(valor) {
  if (!valor) return 0;
  if (typeof valor.toDate === "function") return valor.toDate().getTime();
  if (valor instanceof Date) return valor.getTime();
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

function obterStatus(usuario) {
  const cargos = usuario.cargos || [];

  if (cargos.includes("regional") || obterUnidades(usuario).length === 0) {
    return usuario.status || "Ativo";
  }

  const unidades = obterUnidades(usuario);
  const inativas = usuario.unidadesInativas || [];

  return unidades.some((u) => !inativas.includes(u)) ? "Ativo" : "Inativo";
}

function calcularProfessoresPendentesEmail(usuarios, checks, calendarios) {
  const calendario = calendarios?.[0];
  if (!calendario?.inicio || !calendario?.fim) return [];
  const limite = obterLimiteDePendencias(obterDataAtual());
  const inicio = new Date(`${String(calendario.inicio).slice(0, 10)}T12:00:00`);
  const fim = new Date(`${String(calendario.fim).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(inicio.getTime()) || Number.isNaN(fim.getTime())) return [];
  const excecoes = Array.isArray(calendario.excecoes) ? calendario.excecoes : [];

  return usuarios.filter((professor) => {
    const cargos = [...(professor.cargos || []), professor.cargo].filter(Boolean).map(normalizarTexto);
    return cargos.includes("professor") && (professor.disciplinas || []).length > 0;
  }).map((professor) => {
    const unidades = [...new Set([
      ...String(professor.unidade || "").split(",").map((item) => item.trim()).filter(Boolean),
      ...Object.keys(parseTurmasPorUnidade(professor.turmas || {})),
    ])].filter((unidade) => !(professor.unidadesInativas || []).some((inativa) => normalizarTexto(inativa) === normalizarTexto(unidade)));
    const criadoEm = professor.criadoEm?.toDate?.() || new Date(professor.criadoEm || 0);
    const cadastro = Number.isNaN(criadoEm.getTime()) ? "1970-01-01" : dataLocalString(criadoEm);
    let quantidadePendencias = 0;
    const diaIteracao = new Date(inicio);
    while (diaIteracao <= fim) {
      const dia = dataLocalString(diaIteracao);
      if (dia >= cadastro && dia <= limite && diaIteracao.getDay() !== 0 && diaIteracao.getDay() !== 6) {
        for (const unidade of unidades) {
          const temCheck = checks.some((check) => {
            const status = normalizarTexto(check.status);
            const tipo = normalizarTexto(check.tipo);
            const valido = status === "pendente" || status === "justificado" || tipo === "justificativa"
              || ["concluido", "concluida", "realizado", "realizada", "feito", "feita"].includes(status);
            if (!valido || check.dataReal !== dia || normalizarTexto(check.unidade) !== normalizarTexto(unidade)) return false;
            return check.professorUid ? check.professorUid === professor.id : normalizarTexto(check.professorEmail) === normalizarTexto(professor.email);
          });
          const emExcecao = excecoes.some((excecao) => {
            const de = String(excecao.dataInicio || "").slice(0, 10);
            const ate = String(excecao.dataFim || excecao.dataInicio || "").slice(0, 10);
            return dia >= de && dia <= ate && (!excecao.unidade || normalizarTexto(excecao.unidade) === normalizarTexto(unidade));
          });
          if (!temCheck && !emExcecao) quantidadePendencias++;
        }
      }
      diaIteracao.setDate(diaIteracao.getDate() + 1);
    }
    return { id: professor.id, nome: professor.nome || professor.email, email: professor.email, quantidadePendencias };
  }).filter((professor) => professor.quantidadePendencias > 0)
    .sort((a, b) => b.quantidadePendencias - a.quantidadePendencias || a.nome.localeCompare(b.nome, "pt-BR"));
}

export default function AdminUsers({
  unidadesEscopo,
  perfilAtivo,
  currentUser,
  onBack,
  onChat,
  onFamily,
  onProfileOpen,
  onDirects,
}) {
  const chat = useChatModal();
  const { todas: todasTurmasDb } = useTurmas();
  const { todasUnidades } = useUnidades();
  const { calendarios } = useCalendario();

  const [users, setUsers] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [processando, setProcessando] = useState(false);

  const [isCadastroOpen, setIsCadastroOpen] = useState(false);

  // Estados dos filtros
  const [busca, setBusca] = useState("");
  const [filtroCargo, setFiltroCargo] = useState("todos");
  const [filtroUnidade, setFiltroUnidade] = useState([]);
  const [filtroStatus, setFiltroStatus] = useState("todos");
  const [filtroRegional, setFiltroRegional] = useState([]);

  const [paginaAtual, setPaginaAtual] = useState(1);

  const [modalPermissoes, setModalPermissoes] = useState(null);
  const [modalMaterias, setModalMaterias] = useState(null);
  const [modalStatus, setModalStatus] = useState(null);
  const [deleteUser, setDeleteUser] = useState(null);
  const [perfilProfessor, setPerfilProfessor] = useState(null);
  const [lembreteAberto, setLembreteAberto] = useState(false);
  const [professoresPendentesEmail, setProfessoresPendentesEmail] = useState([]);
  const [destinatariosLembrete, setDestinatariosLembrete] = useState([]);
  const [carregandoPendentesEmail, setCarregandoPendentesEmail] = useState(false);
  const [mensagemLembrete, setMensagemLembrete] = useState("Olá! Este é um lembrete para realizar o check das suas aulas pendentes. Acesse o Sincronismo Pedagógico para atualizar seus registros.");
  const [resultadoLembrete, setResultadoLembrete] = useState("");

  const isAdminOrNucleo = ["admin", "administrador", "nucleo"].includes(perfilAtivo);
  const podeGerenciar = ["admin", "nucleo", "regional"].includes(perfilAtivo);
  const ehRegional = perfilAtivo === "regional";
  const ehDirecao = ["diretor", "coordenador"].includes(perfilAtivo);

  async function carregarUsers() {
    try {
      const snap = await getDocs(collection(db, "users"));
      const lista = [];

      snap.forEach((d) => {
        const data = d.data();

        lista.push({
          id: d.id,
          nome: data.nome || "Sem nome",
          email: data.email || "Sem e-mail",
          cargos: Array.isArray(data.cargos) ? data.cargos : data.cargo ? [data.cargo] : ["professor"],
          cargo: data.cargo || "",
          unidade: data.unidade || "",
          unidadesComando: data.unidadesComando || [],
          unidadesInativas: data.unidadesInativas || [],
          turmasInativas: data.turmasInativas || [],
          turmas: data.turmas || "",
          disciplinas: data.disciplinas || [],
          series: data.series || "",
          status: data.status || "Ativo",
          criadoEm: data.criadoEm,
          criadoEmMs: dataParaMs(data.criadoEm),
        });
      });

      setUsers(lista);
    } catch (err) {
      console.error("Erro ao buscar usuários:", err);
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregarUsers();
  }, []);

  const regionaisDisponiveis = useMemo(() => {
    return users
      .filter((u) => u.cargos.includes("regional"))
      .map((u) => ({ id: u.id, nome: u.nome, unidades: u.unidadesComando || [] }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [users]);

  const cargosDisponiveis = useMemo(() => {
    return [...new Set(users.filter((u) => !u.cargos.includes("admin")).flatMap((u) => u.cargos || []))].sort(
      (a, b) => a.localeCompare(b, "pt-BR")
    );
  }, [users]);

  const usersVisiveis = useMemo(() => {
    return users.filter((u) => {
      if (u.cargos.includes("admin")) return false;
      if (currentUser && u.id === currentUser.uid) return false;

      if (ehDirecao || ehRegional) {
        if (ehDirecao && !u.cargos.includes("professor")) return false;

        const unidadesDoUser = obterUnidades(u);
        if (!unidadesDoUser.some((uni) => (unidadesEscopo || []).includes(uni))) return false;
      }

      return true;
    });
  }, [users, ehRegional, ehDirecao, unidadesEscopo, currentUser]);

  useEffect(() => {
    if (!lembreteAberto) return;
    let cancelado = false;
    setCarregandoPendentesEmail(true);
    setResultadoLembrete("");
    (async () => {
      try {
        const snapshot = await getDocs(collection(db, "checks"));
        if (cancelado) return;
        const checks = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        const professores = calcularProfessoresPendentesEmail(users, checks, calendarios);
        setProfessoresPendentesEmail(professores);
        setDestinatariosLembrete(professores.map((professor) => professor.id));
        setResultadoLembrete("");
      } catch (error) {
        if (!cancelado) setResultadoLembrete(error?.message || "Não foi possível carregar as pendências.");
      } finally {
        if (!cancelado) setCarregandoPendentesEmail(false);
      }
    })();
    return () => { cancelado = true; };
  }, [lembreteAberto, users, calendarios]);

  function abrirRascunhoGmail() {
    const selecionados = professoresPendentesEmail.filter((professor) => destinatariosLembrete.includes(professor.id));
    const destinatarios = selecionados.filter((professor) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(professor.email || "").trim()));
    const semEmail = selecionados.length - destinatarios.length;
    if (!destinatarios.length || !mensagemLembrete.trim()) return;
    const parametros = new URLSearchParams({
      view: "cm",
      fs: "1",
      bcc: destinatarios.map((professor) => professor.email).join(","),
      su: "Lembrete de check de aulas pendentes",
      body: mensagemLembrete.trim(),
    });
    const janela = window.open(`https://mail.google.com/mail/?${parametros.toString()}`, "_blank");
    if (!janela) setResultadoLembrete("O navegador bloqueou a nova guia. Permita pop-ups para abrir o Gmail.");
    else {
      janela.opener = null;
      setResultadoLembrete(`Rascunho aberto no Gmail para ${destinatarios.length} professor(es).${semEmail ? ` ${semEmail} selecionado(s) sem e-mail cadastrado foram ignorados.` : ""} Revise e clique em Enviar no Gmail.`);
    }
  }
  const unidadesUnicas = useMemo(() => {
    let unidades = usersVisiveis.flatMap(obterUnidades);

    if (filtroRegional.length > 0) {
      const permitidas = regionaisDisponiveis
        .filter((r) => filtroRegional.includes(r.id))
        .flatMap((r) => r.unidades || []);
      unidades = unidades.filter((u) => permitidas.includes(u));
    }

    return [...new Set(unidades)].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [usersVisiveis, filtroRegional, regionaisDisponiveis]);

  const usersFiltrados = useMemo(() => {
    const termoBusca = normalizarTexto(busca);

    return usersVisiveis
      .filter((u) => {
        const matchBusca =
          normalizarTexto(u.nome).includes(termoBusca) || normalizarTexto(u.email).includes(termoBusca);

        const matchCargo = filtroCargo === "todos" || u.cargos.includes(filtroCargo);

        const unidadesDoUser = obterUnidades(u);
        const matchUnidade =
          filtroUnidade.length === 0 || unidadesDoUser.some((uni) => filtroUnidade.includes(uni));

        const matchStatus = filtroStatus === "todos" || obterStatus(u) === filtroStatus;

        let matchRegional = true;
        if (filtroRegional.length > 0) {
          const unidadesRegionais = regionaisDisponiveis
            .filter((r) => filtroRegional.includes(r.id))
            .flatMap((r) => r.unidades || []);
          matchRegional =
            filtroRegional.includes(u.id) || unidadesDoUser.some((uni) => unidadesRegionais.includes(uni));
        }

        return matchBusca && matchCargo && matchUnidade && matchStatus && matchRegional;
      })
      .sort((a, b) => b.criadoEmMs - a.criadoEmMs || a.nome.localeCompare(b.nome, "pt-BR"));
  }, [usersVisiveis, busca, filtroCargo, filtroUnidade, filtroStatus, filtroRegional, regionaisDisponiveis]);

  useEffect(() => {
    setPaginaAtual(1);
  }, [busca, filtroCargo, filtroUnidade, filtroStatus, filtroRegional]);

  useEffect(() => {
    if (filtroUnidade.some((u) => !unidadesUnicas.includes(u))) {
      setFiltroUnidade((atual) => atual.filter((u) => unidadesUnicas.includes(u)));
    }
  }, [unidadesUnicas, filtroUnidade]);

  const totalPaginas = Math.max(1, Math.ceil(usersFiltrados.length / POR_PAGINA));
  const paginaSegura = Math.min(paginaAtual, totalPaginas);
  const inicio = (paginaSegura - 1) * POR_PAGINA;
  const usersPaginados = usersFiltrados.slice(inicio, inicio + POR_PAGINA);

  const totalInativos = usersVisiveis.filter((u) => obterStatus(u) === "Inativo").length;
  const totalAtivos = usersVisiveis.length - totalInativos;

  const confirmarMudancaStatus = async (unidadesInativas, turmasInativas) => {
    setProcessando(true);
    try {
      await updateDoc(doc(db, "users", modalStatus.id), { unidadesInativas, turmasInativas });
      setUsers((prev) =>
        prev.map((u) => (u.id === modalStatus.id ? { ...u, unidadesInativas, turmasInativas } : u))
      );
      setModalStatus(null);
    } catch {
      alert("Erro ao mudar status.");
    } finally {
      setProcessando(false);
    }
  };

  const confirmarCargos = async (cargosFinais) => {
    setProcessando(true);
    try {
      await updateDoc(doc(db, "users", modalPermissoes.id), { cargos: cargosFinais });
      setUsers((prev) => prev.map((u) => (u.id === modalPermissoes.id ? { ...u, cargos: cargosFinais } : u)));
      setModalPermissoes(null);
    } catch {
      alert("Erro ao salvar cargos.");
    } finally {
      setProcessando(false);
    }
  };

  const confirmarMaterias = async (disciplinas) => {
    if (!modalMaterias) return;
    setProcessando(true);
    try {
      const normalizadas = [...new Set(disciplinas.filter(Boolean))];
      await updateDoc(doc(db, "users", modalMaterias.id), { disciplinas: normalizadas });
      setUsers((prev) => prev.map((u) => u.id === modalMaterias.id ? { ...u, disciplinas: normalizadas } : u));
      setModalMaterias(null);
    } catch (error) {
      console.error("Erro ao atualizar matérias do professor:", error);
      alert("Não foi possível salvar as matérias do professor.");
    } finally { setProcessando(false); }
  };

  const confirmarExclusao = async () => {
    setProcessando(true);
    try {
      await deleteDoc(doc(db, "users", deleteUser.id));
      setUsers((prev) => prev.filter((u) => u.id !== deleteUser.id));
      setDeleteUser(null);
    } catch {
      alert("Erro ao excluir usuário.");
    } finally {
      setProcessando(false);
    }
  };

  const adicionarUnidade = async (userId, novasUnidades, novaStringTurmas) => {
    try {
      await updateDoc(doc(db, "users", userId), { unidade: novasUnidades, turmas: novaStringTurmas });

      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, unidade: novasUnidades, turmas: novaStringTurmas } : u))
      );

      setModalStatus((prev) =>
        prev ? { ...prev, unidade: novasUnidades, turmas: novaStringTurmas } : prev
      );
      return true;
    } catch (error) {
      console.error("Erro ao vincular unidade ou turma ao usuÃ¡rio:", error);
      alert("NÃ£o foi possÃ­vel salvar a unidade ou turma deste usuÃ¡rio.");
      return false;
    }
  };

  // Removi aquele `if (carregando) return <Loader />` que travava a tela inteira

  return (
    <div className="w-full min-w-0 pb-10 animate-fade-in bg-gray-50/30 min-h-screen">
      <div className="mx-auto max-w-5xl">
        
        <UsersHeader
          user={currentUser} 
          busca={busca} setBusca={setBusca}
          onBack={onBack || (() => window.history.back())}
          onChat={onChat || chat.abrir}
          onFamily={onFamily}
          onProfileOpen={onProfileOpen}
          onDirects={onDirects}
          filtroCargo={filtroCargo} setFiltroCargo={setFiltroCargo}
          filtroStatus={filtroStatus} setFiltroStatus={setFiltroStatus}
          filtroRegional={filtroRegional} setFiltroRegional={setFiltroRegional}
          filtroUnidade={filtroUnidade} setFiltroUnidade={setFiltroUnidade}
          regionaisDisponiveis={regionaisDisponiveis}
          unidadesDisponiveis={unidadesUnicas}
          cargosDisponiveis={cargosDisponiveis}
        />

        {isAdminOrNucleo && <section className="mx-4 mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:mx-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="font-black text-gray-900">Lembrete de check</h2><p className="text-xs text-gray-600">Prepare um e-mail para todos os professores com checks pendentes.</p></div>
            <div className="flex gap-2"><button type="button" onClick={() => setLembreteAberto((aberto) => !aberto)} className="rounded-full bg-black px-4 py-2 text-xs font-bold text-white">{lembreteAberto ? "Fechar" : "Disparar lembrete"}</button></div>
          </div>
          {lembreteAberto && <div className="mt-4 space-y-3">
            <textarea value={mensagemLembrete} onChange={(e) => setMensagemLembrete(e.target.value)} rows={3} className="w-full rounded-xl border border-gray-200 bg-white p-3 text-sm outline-none focus:ring-2 focus:ring-amber-300" aria-label="Mensagem de lembrete" />
            <div className="max-h-48 space-y-1 overflow-y-auto rounded-xl bg-white p-2">
              {carregandoPendentesEmail && <p className="p-3 text-center text-xs text-gray-500">Buscando pendências...</p>}
              {!carregandoPendentesEmail && professoresPendentesEmail.map((professor) => <label key={professor.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-amber-50"><input type="checkbox" checked={destinatariosLembrete.includes(professor.id)} onChange={() => setDestinatariosLembrete((atual) => atual.includes(professor.id) ? atual.filter((id) => id !== professor.id) : [...atual, professor.id])} className="accent-black"/><span className="min-w-0 flex-1 truncate">{professor.nome}</span><span className="text-gray-500">{professor.email || "Sem e-mail cadastrado"}</span><span className="shrink-0 rounded-full bg-rose-50 px-2 py-1 font-bold text-rose-700">{professor.quantidadePendencias} pend.</span></label>)}
              {!carregandoPendentesEmail && !professoresPendentesEmail.length && <p className="p-3 text-center text-xs text-gray-500">Nenhum professor com check pendente.</p>}
            </div>
            <p className="text-xs text-gray-500">O Gmail abrirá em uma nova guia com os destinatários em cópia oculta. Revise e confirme o envio por lá.</p>
            <div className="flex flex-wrap items-center justify-between gap-3"><p role="status" className="text-xs font-semibold text-gray-700">{resultadoLembrete}</p><button type="button" disabled={!destinatariosLembrete.length || !mensagemLembrete.trim() || carregandoPendentesEmail} onClick={abrirRascunhoGmail} className="rounded-full bg-amber-300 px-4 py-2 text-xs font-black text-gray-900 disabled:opacity-50">{`Abrir Gmail (${destinatariosLembrete.length})`}</button></div>
          </div>}
        </section>}

        <UsersList
          carregando={carregando} // Passando para exibir o Skeleton
          users={usersPaginados}
          totalFiltrado={usersFiltrados.length}
          totalGeral={usersVisiveis.length}
          ativos={totalAtivos}
          inativos={totalInativos}
          podeGerenciar={podeGerenciar}
          ehDirecao={ehDirecao}
          onOpenStatus={setModalStatus}
          onOpenPermissions={isAdminOrNucleo ? setModalPermissoes : undefined}
          onOpenProfile={setPerfilProfessor}
          onOpenSubjects={isAdminOrNucleo ? setModalMaterias : undefined}
          onDelete={setDeleteUser}
        />

        {/* Paginação só aparece se não estiver carregando */}
        {!carregando && (
          <UsersPagination
            paginaAtual={paginaSegura}
            setPaginaAtual={setPaginaAtual}
            totalPaginas={totalPaginas}
            total={usersFiltrados.length}
          />
        )}
      </div>

      {modalStatus && (
        <StatusModal
          user={modalStatus}
          ehRegional={ehRegional}
          perfilAtivo={perfilAtivo}
          unidadesEscopo={unidadesEscopo}
          todasTurmasDb={todasTurmasDb}
          todasUnidades={todasUnidades}
          processando={processando}
          onClose={() => setModalStatus(null)}
          onSave={confirmarMudancaStatus}
          onAddUnit={adicionarUnidade}
        />
      )}

      {modalPermissoes && isAdminOrNucleo && (
        <PermissionsModal
          user={modalPermissoes}
          processando={processando}
          onClose={() => setModalPermissoes(null)}
          onSave={confirmarCargos}
        />
      )}

      {modalMaterias && isAdminOrNucleo && <SubjectsModal user={modalMaterias} processando={processando} onClose={() => setModalMaterias(null)} onSave={confirmarMaterias}/>}

      {deleteUser && (
        <DeleteModal
          user={deleteUser}
          processando={processando}
          onClose={() => setDeleteUser(null)}
          onConfirm={confirmarExclusao}
        />
      )}

      {perfilProfessor && <TeacherProfileModal user={perfilProfessor} onClose={() => setPerfilProfessor(null)} />}

      {isCadastroOpen && (
        <CadastrarUsuario
          onClose={() => setIsCadastroOpen(false)}
          onSuccess={() => {
            setIsCadastroOpen(false);
            carregarUsers();
          }}
          perfilAtivo={perfilAtivo}
          unidadesEscopo={unidadesEscopo}
        />
      )}
      <ChatModal aberto={chat.aberto} onClose={chat.fechar} />
    </div>
  );
}
