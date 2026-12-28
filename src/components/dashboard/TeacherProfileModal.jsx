
// src/components/dashboard/TeacherProfileModal.jsx
import { useState, useEffect, useMemo } from "react";
import { collection, query, where, getDocs } from "firebase/firestore";
import { db } from "../../services/firebase";
import { useCalendario } from "../../hooks/useCalendario";
import { parseTurmasPorUnidade, chaveTurma } from "../../utils/turmas";
import { obterInicioVinculoTurma } from "../../utils/vinculosTurmaMateria";
import { obterDataAtual, obterLimiteDePendencias } from "../../config/dataAtual";
import { CalendarDays, Loader2, MessageCircle, Star, UserRound } from "lucide-react";
import { agruparUnidades, extrairUnidades, unidadeDentroDoEscopo } from "../../utils/unidades";
import ModalShell from "./users/ModalShell";
import ProfileTabs from "./profile/ProfileTabs";
import ProfileCheckList from "./profile/ProfileCheckList";
import { formatarCPF, normalizarCPF, validarCPF } from "../../services/cpfService";
import { atualizarIdentidadeUsuario, obterIdentidadeUsuario } from "../../services/userIdentity";
import { obterAnoLetivoAtual, obterValorPorAno } from "../../utils/anoLetivo";

function normalizarTexto(t) {
  return String(t || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function gerarDiasUteis(dataInicio, dataFim) {
  const dias = [];
  let atual = new Date(dataInicio);

  while (atual <= dataFim) {
    const diaSemana = atual.getDay();

    if (diaSemana !== 0 && diaSemana !== 6) {
      const strData = new Date(
        atual.getTime() - atual.getTimezoneOffset() * 60000
      )
        .toISOString()
        .split("T")[0];

      dias.push(strData);
    }

    atual.setDate(atual.getDate() + 1);
  }

  return dias;
}

export default function TeacherProfileModal({ user, perfilAtivo, unidadesEscopo, onClose, onDirectMessage, onAddShortcut, podeAlterarCPF = false, podeEditarIdentidade = false, onCPFChanged, onIdentityChanged, modo = "historico" }) {
  const { isDiaLetivo, calendarios } = useCalendario();

  const [abaAtiva, setAbaAtiva] = useState("pendente");
  const [checksReais, setChecksReais] = useState([]);
  const [pendentesGerados, setPendentesGerados] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erroCarregamento, setErroCarregamento] = useState("");
  const [mesFiltro, setMesFiltro] = useState(() => new Date().toISOString().slice(0, 7));
  const [cpfAtual, setCpfAtual] = useState(() => formatarCPF(user?.cpf));
  const [novoCpf, setNovoCpf] = useState(() => formatarCPF(user?.cpf));
  const [salvandoCpf, setSalvandoCpf] = useState(false);
  const [erroCpf, setErroCpf] = useState("");
  const [sucessoCpf, setSucessoCpf] = useState("");
  const [nomeDraft, setNomeDraft] = useState(user?.nome || "");
  const [usernameDraft, setUsernameDraft] = useState(user?.username || "");
  const [emailDraft, setEmailDraft] = useState(user?.email || "");
  const [salvandoIdentidade, setSalvandoIdentidade] = useState(false);
  const [erroIdentidade, setErroIdentidade] = useState("");
  const [sucessoIdentidade, setSucessoIdentidade] = useState("");
  const unidadesPermitidas = useMemo(() => extrairUnidades(unidadesEscopo), [unidadesEscopo]);
  const escopoRestrito = perfilAtivo === "regional"
    || ["diretor", "direcao", "coordenador"].includes(perfilAtivo);

  useEffect(() => {
    const cpfFormatado = formatarCPF(user?.cpf);
    setCpfAtual(cpfFormatado);
    setNovoCpf(cpfFormatado);
    setNomeDraft(user?.nome || "");
    setUsernameDraft(user?.username || "");
    setEmailDraft(user?.email || "");
  }, [user?.cpf, user?.nome, user?.username, user?.email]);

  useEffect(() => {
    if (modo !== "editar" || !podeAlterarCPF) return undefined;
    let ativo = true;
    obterIdentidadeUsuario(user.id || user.uid)
      .then((identidade) => {
        if (!ativo) return;
        const cpfFormatado = formatarCPF(identidade?.cpf);
        setCpfAtual(cpfFormatado);
        setNovoCpf(cpfFormatado);
      })
      .catch((error) => {
        console.warn("Não foi possível carregar o CPF atual:", error);
      });
    return () => { ativo = false; };
  }, [modo, podeAlterarCPF, user?.id, user?.uid]);

  const turmasAtivasPorUnidade = useMemo(() => {
    if (!user) return {};

    const anoLetivo = obterAnoLetivoAtual();
    const mapa = parseTurmasPorUnidade(
      obterValorPorAno(user.turmasPorAno, anoLetivo, user.turmas || "")
    );
    const inativasU = new Set(
      obterValorPorAno(user.unidadesInativasPorAno, anoLetivo, user.unidadesInativas || [])
    );
    const inativasT = new Set(
      obterValorPorAno(user.turmasInativasPorAno, anoLetivo, user.turmasInativas || [])
    );
    const resultado = {};

    Object.entries(mapa).forEach(([uni, turmas]) => {
      if (escopoRestrito && !unidadeDentroDoEscopo(uni, unidadesPermitidas)) return;
      if (inativasU.has(uni)) return;

      const ativas = turmas.filter(
        (t) => !inativasT.has(chaveTurma(uni, t))
      );

      if (ativas.length > 0) {
        resultado[uni] = ativas;
      }
    });

    return resultado;
  }, [user, escopoRestrito, unidadesPermitidas]);

  useEffect(() => {
    if (!user?.id) return;

    let cancelado = false;

    async function carregar() {
      setCarregando(true);
      setErroCarregamento("");

      try {
        const gruposUnidades = escopoRestrito ? agruparUnidades(unidadesPermitidas) : [null];
        if (escopoRestrito && gruposUnidades.length === 0) {
          setChecksReais([]);
          setPendentesGerados([]);
          setCarregando(false);
          return;
        }

        const camposUid = ["professorUid", "uid"];
        const consultas = gruposUnidades.flatMap((grupo) => camposUid.map(async (campoUid) => {
          const filtros = [where(campoUid, "==", user.uid || user.id)];
          if (grupo?.length === 1) filtros.push(where("unidade", "==", grupo[0]));
          else if (grupo?.length) filtros.push(where("unidade", "in", grupo));
          try {
            return await getDocs(query(collection(db, "checks"), ...filtros));
          } catch (error) {
            if (error.code !== "failed-precondition" || !grupo?.length) throw error;
            const filtrosCompatibilidade = grupo.length === 1
              ? [where("unidade", "==", grupo[0])]
              : [where("unidade", "in", grupo)];
            const snapshot = await getDocs(query(collection(db, "checks"), ...filtrosCompatibilidade));
            const uidAlvo = user.uid || user.id;
            const documentos = snapshot.docs.filter((documento) => {
              const dado = documento.data();
              return (dado.professorUid || dado.uid) === uidAlvo;
            });
            return { docs: documentos };
          }
        }));
        const snapshots = await Promise.all(consultas);

        if (cancelado) return;

        const checksUnicos = new Map();
        snapshots.forEach((snapshot) => snapshot.docs.forEach((d) => checksUnicos.set(d.id, d)));
        const listaChecks = [];

        checksUnicos.forEach((d) => {
          const data = d.data();
          if (escopoRestrito && !unidadeDentroDoEscopo(data.unidade, unidadesPermitidas)) return;
          const dataHora = data.dataHora
            ? new Date(data.dataHora)
            : null;

          listaChecks.push({
            id: d.id,
            tipo: data.tipo || "aula",
            status: data.status || "pendente",
            disciplina: data.disciplina || "",
            serie: data.serie || "",
            unidade: data.unidade || "",
            aulaIndex: data.aulaIndex || "",
            diaNome: data.diaNome || "",
            dataReal: data.dataReal || "",
            justificativa: data.justificativa || "",
            decisaoJustificativa: data.decisaoJustificativa || "pendente",
            observacao: data.observacao || "",
            dataHora,
          });
        });

        listaChecks.sort(
          (a, b) =>
            (b.dataHora?.getTime() || 0) -
            (a.dataHora?.getTime() || 0)
        );

        const checksDoVinculo = listaChecks.filter((check) => {
          const inicioVinculo = obterInicioVinculoTurma(user, check.unidade, check.serie);
          return !inicioVinculo || !check.dataReal || check.dataReal >= inicioVinculo;
        });
        setChecksReais(checksDoVinculo);

        const agora = obterDataAtual();
        agora.setHours(0, 0, 0, 0);
        const limitePendencias = obterLimiteDePendencias(agora);

        let dataCadastro = new Date(0);

        if (user.criadoEm) {
          dataCadastro = user.criadoEm.toDate
            ? user.criadoEm.toDate()
            : new Date(user.criadoEm);
        }

        dataCadastro.setHours(0, 0, 0, 0);

        const calAtivo = calendarios[0];
        const listaPendentes = [];

        if (calAtivo && calAtivo.inicio && calAtivo.fim) {
          const diasUteis = gerarDiasUteis(
            new Date(calAtivo.inicio + "T12:00:00"),
            new Date(calAtivo.fim + "T12:00:00")
          );

          diasUteis.forEach((diaStr) => {
            const dataObj = new Date(diaStr + "T12:00:00");

            if (dataObj < dataCadastro || diaStr > limitePendencias) return;
            if (!isDiaLetivo(dataObj, "", "")) return;

            Object.entries(turmasAtivasPorUnidade).forEach(
              ([uni, turmas]) => {
                turmas.forEach((turma) => {
                  const inicioVinculo = obterInicioVinculoTurma(user, uni, turma);
                  if (inicioVinculo && diaStr < inicioVinculo) return;
                  const checkDoDia = listaChecks.find(
                    (c) =>
                      c.dataReal === diaStr &&
                      (!c.unidade || normalizarTexto(c.unidade) === normalizarTexto(uni)) &&
                      (
                        normalizarTexto(c.serie) ===
                          normalizarTexto(turma) ||
                        normalizarTexto(c.serie).includes(
                          normalizarTexto(turma)
                        ) ||
                        normalizarTexto(turma).includes(
                          normalizarTexto(c.serie)
                        )
                      )
                  );

                  if (!checkDoDia) {
                    listaPendentes.push({
                      id: `pendente_${diaStr}_${turma}`,
                      tipo: "pendente",
                      status: "pendente",
                      disciplina: "Aula não registrada",
                      serie: turma,
                      unidade: uni,
                      dataReal: diaStr,
                      dataHora: dataObj,
                    });
                  }
                });
              }
            );
          });
        }

        listaPendentes.sort(
          (a, b) =>
            (b.dataHora?.getTime() || 0) -
            (a.dataHora?.getTime() || 0)
        );

        if (!cancelado) {
          setPendentesGerados(listaPendentes);
        }
      } catch (e) {
        console.error("Erro ao carregar atividades do perfil:", e);
        if (!cancelado) setErroCarregamento("Não foi possível carregar as atividades deste perfil.");
      } finally {
        if (!cancelado) {
          setCarregando(false);
        }
      }
    }

    carregar();

    return () => {
      cancelado = true;
    };
  }, [user, perfilAtivo, escopoRestrito, unidadesPermitidas, calendarios, isDiaLetivo, turmasAtivasPorUnidade]);

  const pendentesFiltrados = useMemo(
    () => pendentesGerados.filter((item) => !mesFiltro || String(item.dataReal || "").startsWith(mesFiltro)),
    [pendentesGerados, mesFiltro]
  );
  const checksFiltrados = useMemo(
    () => checksReais.filter((item) => !mesFiltro || String(item.dataReal || "").startsWith(mesFiltro)),
    [checksReais, mesFiltro]
  );

  const listaAtiva =
    abaAtiva === "pendente"
      ? pendentesFiltrados
      : abaAtiva === "justificado"
        ? checksFiltrados.filter(
            (c) =>
              c.tipo === "justificativa" && c.decisaoJustificativa === "aprovada"
          )
        : checksFiltrados.filter(
            (c) =>
              c.tipo !== "justificativa" && c.status !== "pendente"
          );

  const counts = {
    pendente: pendentesFiltrados.length,
    feito: checksFiltrados.filter((item) => item.tipo !== "justificativa" && item.status !== "pendente").length,
    justificado: checksFiltrados.filter((item) => item.tipo === "justificativa" && item.decisaoJustificativa === "aprovada").length,
  };

  const alterarCPF = async () => {
    setErroCpf("");
    setSucessoCpf("");
    const cpfNormalizado = normalizarCPF(novoCpf);
    if (!validarCPF(cpfNormalizado)) {
      setErroCpf("Informe um CPF válido.");
      return;
    }
    setSalvandoCpf(true);
    try {
      await atualizarIdentidadeUsuario({
        uid: user.id || user.uid,
        cpf: cpfNormalizado,
      });
      const cpfFormatado = formatarCPF(cpfNormalizado);
      setCpfAtual(cpfFormatado);
      setNovoCpf(cpfFormatado);
      setSucessoCpf("CPF atualizado.");
      onCPFChanged?.(user.id || user.uid, cpfNormalizado);
    } catch (error) {
      console.error("Erro ao alterar CPF:", error);
      setErroCpf(error?.message || "Não foi possível alterar o CPF.");
    } finally {
      setSalvandoCpf(false);
    }
  };

  const salvarIdentidade = async () => {
    setErroIdentidade("");
    setSucessoIdentidade("");
    setSalvandoIdentidade(true);
    try {
      await atualizarIdentidadeUsuario({
        uid: user.id || user.uid,
        nome: nomeDraft,
        username: usernameDraft,
        email: emailDraft,
      });
      setSucessoIdentidade("Dados atualizados.");
      onIdentityChanged?.(user.id || user.uid, {
        nome: nomeDraft.trim(),
        username: usernameDraft.trim().replace(/^@+/, "").toLowerCase(),
        email: emailDraft.trim().toLowerCase(),
      });
    } catch (error) {
      console.error("Erro ao atualizar identidade:", error);
      setErroIdentidade(error?.message || "Não foi possível atualizar os dados.");
    } finally {
      setSalvandoIdentidade(false);
    }
  };

  
  return (
    <ModalShell
      title="Perfil do professor"
      subtitle={user?.nome || "Usuário"}
      icon={UserRound}
      maxWidth="max-w-xl"
      onClose={onClose}
    >
      <div className="space-y-4 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-100 bg-gray-50 p-4">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-gray-900">{user?.nome || "Usuário"}</p>
            <p className="truncate text-xs font-medium text-gray-500">{user?.email || "Sem e-mail"}</p>
          </div>
          <div className="flex items-center gap-2">
            {onDirectMessage && <button type="button" onClick={() => onDirectMessage(user)} className="flex items-center gap-2 rounded-xl bg-pensi-yellow px-3 py-2 text-xs font-semibold text-gray-950"><MessageCircle size={15} /> Direct</button>}
            {onAddShortcut && <button type="button" onClick={() => onAddShortcut(user)} className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-bold text-gray-700"><Star size={15} /> Atalho</button>}
          </div>
        </div>

        {modo === "editar" && podeAlterarCPF && (
          <div className="rounded-2xl border border-gray-100 bg-white p-4">
            <label htmlFor="cpf-perfil-usuario" className="mb-2 block text-xs font-semibold text-gray-700">CPF do usuário</label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="cpf-perfil-usuario"
                value={novoCpf || formatarCPF(user?.cpf)}
                onChange={(event) => setNovoCpf(formatarCPF(event.target.value))}
                onFocus={(event) => event.currentTarget.select()}
                inputMode="numeric"
                maxLength={14}
                autoComplete="off"
                className="min-h-11 min-w-0 flex-1 rounded-xl border border-gray-200 px-3 text-sm font-medium outline-none focus:border-gray-400"
              />
              <button type="button" disabled={salvandoCpf || normalizarCPF(novoCpf) === normalizarCPF(cpfAtual)} onClick={alterarCPF} className="min-h-11 rounded-xl bg-gray-900 px-4 text-sm font-semibold text-white disabled:opacity-50">
                {salvandoCpf ? "Salvando…" : "Alterar CPF"}
              </button>
            </div>
            {erroCpf && <p role="alert" className="mt-2 text-xs font-semibold text-rose-700">{erroCpf}</p>}
            {sucessoCpf && <p className="mt-2 text-xs font-semibold text-emerald-700">{sucessoCpf}</p>}
          </div>
        )}

        {modo === "editar" && podeEditarIdentidade && (
          <div className="rounded-2xl border border-gray-100 bg-white p-4">
            <h3 className="mb-3 text-sm font-semibold text-gray-900">Editar identidade</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-gray-700">
                Nome
                <input value={nomeDraft} onChange={(event) => setNomeDraft(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-gray-200 px-3 text-sm font-medium outline-none focus:border-gray-400" />
              </label>
              <label className="text-xs font-semibold text-gray-700">
                @username
                <input value={usernameDraft} onChange={(event) => setUsernameDraft(event.target.value.replace(/^@+/, ""))} maxLength={20} className="mt-1 min-h-11 w-full rounded-xl border border-gray-200 px-3 text-sm font-medium outline-none focus:border-gray-400" />
              </label>
              <label className="text-xs font-semibold text-gray-700 sm:col-span-2">
                E-mail
                <input type="email" value={emailDraft} onChange={(event) => setEmailDraft(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-gray-200 px-3 text-sm font-medium outline-none focus:border-gray-400" />
              </label>
            </div>
            <button type="button" disabled={salvandoIdentidade} onClick={salvarIdentidade} className="mt-3 min-h-11 w-full rounded-xl bg-gray-900 px-4 text-sm font-semibold text-white disabled:opacity-50">
              {salvandoIdentidade ? "Salvando…" : "Salvar dados"}
            </button>
            {erroIdentidade && <p role="alert" className="mt-2 text-xs font-semibold text-rose-700">{erroIdentidade}</p>}
            {sucessoIdentidade && <p className="mt-2 text-xs font-semibold text-emerald-700">{sucessoIdentidade}</p>}
          </div>
        )}

        {modo === "historico" && <div className="flex items-center justify-between gap-3 rounded-2xl border border-gray-100 bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-gray-700">
            <CalendarDays size={15} className="text-gray-500" />
            Período
          </div>
          <input type="month" value={mesFiltro} onChange={(event) => setMesFiltro(event.target.value)} className="rounded-xl border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 outline-none focus:border-gray-400" />
        </div>}

        {modo === "historico" && <ProfileTabs
          abaAtiva={abaAtiva}
          setAbaAtiva={setAbaAtiva}
          counts={counts}
        />}
        {modo === "historico" && <div className="min-h-0 rounded-2xl bg-gray-50/60 p-4 sm:p-5">
        {erroCarregamento ? (
          <p role="alert" className="rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
            {erroCarregamento}
          </p>
        ) : carregando ? (
          <div className="flex flex-col items-center justify-center py-16">
            <Loader2 className="mb-3 h-8 w-8 animate-spin text-gray-500" />

            <p className="text-[10px] font-black uppercase tracking-widest text-gray-500">
              Carregando atividades...
            </p>
          </div>
        ) : (
          <ProfileCheckList
            lista={listaAtiva}
            abaAtiva={abaAtiva}
          />
        )}
        </div>}
      </div>
    </ModalShell>
  );

}
