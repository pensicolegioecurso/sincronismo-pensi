import { useEffect, useState } from "react";
import { CheckCircle2, Clock3, Loader2, RotateCw, XCircle } from "lucide-react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../../services/firebase";
import { chaveItemSolicitacao, obterItensSolicitacao } from "../../services/teacherAffiliationRequests";
import BottomSheetShell from "./BottomSheetShell";

function dataEmMilissegundos(valor) {
  const data = typeof valor?.toDate === "function" ? valor.toDate() : new Date(valor || 0);
  return Number.isNaN(data.getTime()) ? 0 : data.getTime();
}

function formatarData(valor) {
  if (!valor) return "Data indisponível";
  const data = typeof valor?.toDate === "function" ? valor.toDate() : new Date(valor);
  if (Number.isNaN(data.getTime())) return "Data indisponível";
  return data.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function statusDaSolicitacao(status) {
  if (status === "approved") {
    return {
      label: "Aceita",
      Icon: CheckCircle2,
      className: "bg-emerald-50 text-emerald-700",
    };
  }
  if (status === "rejected") {
    return {
      label: "Recusada",
      Icon: XCircle,
      className: "bg-rose-50 text-rose-700",
    };
  }
  if (status === "pending") {
    return {
      label: "Em andamento",
      Icon: Clock3,
      className: "bg-amber-50 text-amber-700",
    };
  }
  if (status === "partially_approved") {
    return {
      label: "Parcialmente aceita",
      Icon: CheckCircle2,
      className: "bg-sky-50 text-sky-700",
    };
  }
  return {
    label: "Status indisponível",
    Icon: Clock3,
    className: "bg-gray-100 text-gray-600",
  };
}

export default function TeacherAffiliationRequestHistory({ open, onClose, user }) {
  const [resultado, setResultado] = useState(null);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    if (!open || !user?.uid) return undefined;
    let ativo = true;

    getDocs(query(
      collection(db, "solicitacoes_vinculo_professor"),
      where("professorUid", "==", user.uid)
    )).then((snapshot) => {
      if (!ativo) return;
      const items = snapshot.docs
        .map((documento) => ({ id: documento.id, ...documento.data() }))
        .sort((a, b) => dataEmMilissegundos(b.createdAt) - dataEmMilissegundos(a.createdAt));
      setResultado({ uid: user.uid, solicitacoes: items, erro: "" });
    }).catch((error) => {
      console.error("Erro ao carregar histórico de solicitações de vínculo:", error);
      if (ativo) setResultado({
        uid: user.uid,
        solicitacoes: [],
        erro: "Não foi possível carregar suas solicitações. Tente novamente.",
      });
    });

    return () => { ativo = false; };
  }, [open, user?.uid, tentativa]);

  const resultadoAtual = resultado?.uid === user?.uid ? resultado : null;
  const carregando = open && !resultadoAtual;
  const solicitacoes = (resultadoAtual?.solicitacoes || []).flatMap((solicitacao) => {
    const itens = obterItensSolicitacao(solicitacao);
    if (!itens.length) return [{ id: solicitacao.id, solicitacao, item: null, status: solicitacao.status }];
    return itens.map((item) => {
      const itemId = chaveItemSolicitacao(item);
      const revisao = (Array.isArray(solicitacao.itensRevisados) ? solicitacao.itensRevisados : [])
        .find((itemRevisado) => itemRevisado.itemId === itemId);
      return {
        id: `${solicitacao.id}:${itemId}`,
        solicitacao,
        item,
        status: revisao?.status || solicitacao.status,
        reviewedAt: revisao?.reviewedAt || solicitacao.reviewedAt,
      };
    });
  });
  const erro = resultadoAtual?.erro || "";

  return (
    <BottomSheetShell
      open={open}
      title="Minhas solicitações"
      description="Acompanhe os pedidos enviados e o resultado da análise."
      icon={Clock3}
      onClose={onClose}
      maxWidth="max-w-xl"
    >
      {carregando ? (
        <div className="flex items-center justify-center gap-2 py-12 text-sm font-semibold text-gray-500">
          <Loader2 className="animate-spin" size={18} />
          Carregando solicitações...
        </div>
      ) : erro ? (
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <p role="alert" className="text-sm font-medium text-rose-700">{erro}</p>
          <button
            type="button"
            onClick={() => {
              setResultado(null);
              setTentativa((atual) => atual + 1);
            }}
            className="inline-flex items-center gap-2 rounded-full border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            <RotateCw size={15} />
            Tentar novamente
          </button>
        </div>
      ) : solicitacoes.length ? (
        <div className="divide-y divide-gray-100">
          {solicitacoes.map(({ id, solicitacao, item, status: statusAtual, reviewedAt }) => {
            const status = statusDaSolicitacao(statusAtual);
            const StatusIcon = status.Icon;
            return (
              <article key={id} className="py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <p className="min-w-0 flex-1 text-sm font-semibold leading-5 text-gray-900">
                    {item?.tipo === "turma"
                      ? `${item.nome}${item.serie ? ` · ${item.serie}` : ""}`
                      : item?.nome || "Solicitação de vínculo"}
                  </p>
                  <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${status.className}`}>
                    <StatusIcon size={14} />
                    {status.label}
                  </span>
                </div>
                {item?.tipo === "turma" && <p className="mt-1 text-xs text-gray-500">Turma · {item.unidade}{item.materiaNome ? ` · Matéria: ${item.materiaNome}` : ""}</p>}
                {item?.tipo === "materia" && <p className="mt-1 text-xs text-gray-500">Matéria</p>}
                <p className="mt-2 text-xs text-gray-500">Enviada em {formatarData(solicitacao.createdAt)}</p>
                {reviewedAt && (
                  <p className="mt-1 text-xs text-gray-500">Analisada em {formatarData(reviewedAt)}</p>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <p className="py-10 text-center text-sm text-gray-500">Você ainda não fez solicitações.</p>
      )}
    </BottomSheetShell>
  );
}
