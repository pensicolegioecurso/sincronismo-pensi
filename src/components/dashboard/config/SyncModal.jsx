import { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { serverTimestamp } from "firebase/firestore";
import { BookOpen, FileSpreadsheet, MapPin, Upload } from "lucide-react";
import { ehAbaAuxiliarSincronismo, salvarSincronismo } from "../../../services/sincronismos";
import { useMaterias } from "../../../hooks/useMaterias";
import { useSegmentos } from "../../../hooks/useSegmentos";
import { useUnidades } from "../../../hooks/useUnidades";
import { useBottomSheet } from "../../../hooks/useBottomSheet";
import { permitirAcaoLocal } from "../../../utils/actionRateLimit";
import { segmentoAbrangeTurma } from "../../../utils/turmas";
import BottomSheetHandle from "../BottomSheetHandle";
import { obterDataAtual } from "../../../config/dataAtual";
import { useAnosLetivos } from "../../../hooks/useAnosLetivos";

const normalizar = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const field = "min-h-12 w-full rounded-xl border border-gray-200 bg-[#f7f7f7] px-4 py-3 text-sm font-medium text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-gray-400 focus:bg-white focus:ring-2 focus:ring-gray-100";

export default function SyncModal({ onClose, unidades = [], inline = false, embedded = false }) {
  const { closing, close } = useBottomSheet(onClose, 280, !inline);
  const [nome, setNome] = useState("");
  const { anosLetivos, carregandoAnos } = useAnosLetivos();
  const anoAtualSistema = String(obterDataAtual().getFullYear());
  const anoPadrao = anosLetivos.includes(anoAtualSistema)
    ? anoAtualSistema
    : [...anosLetivos]
      .sort((a, b) => Number(b) - Number(a))
      .find((anoLetivo) => Number(anoLetivo) <= Number(anoAtualSistema))
      || [...anosLetivos].sort((a, b) => Number(b) - Number(a))[0]
      || "";
  const [ano, setAno] = useState("");
  useEffect(() => {
    if (!carregandoAnos && !ano && anoPadrao) setAno(anoPadrao);
  }, [ano, anoPadrao, carregandoAnos]);
  const [materia, setMateria] = useState("");
  const [guias, setGuias] = useState([]);
  const [modoUnidades, setModoUnidades] = useState("todas");
  const [unidadeUnica, setUnidadeUnica] = useState("");
  const [unidadeExcluida, setUnidadeExcluida] = useState("");
  const [unidadesSelecionadas, setUnidadesSelecionadas] = useState([]);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const { materias, carregandoMaterias } = useMaterias();
  const { segmentos } = useSegmentos();
  const { todasUnidades: unidadesDoBanco } = useUnidades();
  const listaUnidades = unidadesDoBanco.length ? unidadesDoBanco : unidades;
  const opcoesSegmento = useMemo(() =>
    segmentos.map((item) => item.nome)
      .map((segmento) => String(segmento || "").trim())
      .filter(Boolean),
  [segmentos]);

  async function lerArquivo(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!permitirAcaoLocal("import-sync", 3000) || file.size > 10 * 1024 * 1024) { setErro("Aguarde antes de importar novamente e use um arquivo de até 10 MB."); event.target.value = ""; return; }
    setErro("");
    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: false });
      const novasGuias = workbook.SheetNames
        .filter((sheetName) => !ehAbaAuxiliarSincronismo(sheetName))
        .map((sheetName) => ({
          nome: sheetName,
          segmentos: opcoesSegmento.filter((serie) =>
            normalizar(serie) === normalizar(sheetName) || segmentoAbrangeTurma(serie, sheetName)
          ),
          rows: XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, defval: "", raw: false }),
        }));
      if (!novasGuias.length) {
        setErro("Não foi encontrada nenhuma aba de série para importar.");
        event.target.value = "";
        return;
      }
      if (novasGuias.reduce((total, guia) => total + guia.rows.length, 0) > 20000) throw new Error("A planilha excede o limite de 20 mil linhas.");
      setGuias(novasGuias);
      setNome((atual) => atual || file.name.replace(/\.[^.]+$/, ""));
    } catch (error) {
      console.error(error);
      setErro("Não foi possível ler a planilha. Envie um arquivo .xlsx ou .xls.");
    }
  }

  async function salvar(event) {
    event.preventDefault();
    setErro("");
    if (!nome.trim() || !materia || !guias.length || !anosLetivos.includes(String(ano))) {
      setErro("Informe o nome, a matéria e um ano cadastrado em calendário.");
      return;
    }
    if (modoUnidades === "uma" && !unidadeUnica) { setErro("Escolha a unidade deste sincronismo."); return; }
    if (modoUnidades === "todasMenos" && !unidadeExcluida) { setErro("Escolha a unidade que ficará de fora."); return; }
    if (modoUnidades === "selecionadas" && !unidadesSelecionadas.length) { setErro("Selecione pelo menos uma unidade."); return; }
    setSalvando(true);
    try {
      const materiaInfo = materias.find((item) => item.key === materia);
      const lista = modoUnidades === "uma" ? [unidadeUnica] : modoUnidades === "selecionadas" ? unidadesSelecionadas : [];
      await salvarSincronismo({ nome: nome.trim(), ano: String(ano), materia, materiaNome: materiaInfo?.nome || materia, unidades: lista, unidadesExcluidas: modoUnidades === "todasMenos" ? [unidadeExcluida] : [], todasUnidades: modoUnidades !== "uma" && modoUnidades !== "selecionadas", ativo: true, criadoEm: serverTimestamp() }, guias);
      close();
    } catch (error) {
      console.error(error);
      setErro("Não foi possível salvar o sincronismo. Tente novamente.");
    } finally { setSalvando(false); }
  }

  return <div className={`${inline ? "w-full bg-white" : "bottom-sheet-backdrop fixed inset-0 z-[100] flex items-end justify-center bg-gray-950/35 backdrop-blur-sm"} ${closing ? "is-closing" : ""}`} onClick={(event) => { if (!inline && event.target === event.currentTarget) close(); }}>
    <div className={`${inline ? embedded ? "w-full" : "mx-auto w-full max-w-[1100px]" : "bottom-sheet-panel max-h-[94dvh] w-full max-w-xl overflow-hidden rounded-t-[28px] border border-gray-100 bg-white font-sans shadow-[0_-12px_40px_rgba(0,0,0,0.12)]"} ${closing ? "is-closing" : ""}`} onClick={(event) => event.stopPropagation()}>
      {!inline && <BottomSheetHandle onClose={close} />}
      {!embedded && (
        <header className="flex items-center gap-3 px-5 pb-4 pt-5 sm:px-7">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gray-100 text-gray-800"><BookOpen size={21} /></div>
          <div className="min-w-0 flex-1"><h2 className="text-lg font-black">Novo sincronismo</h2><p className="text-xs text-gray-500">Cadastre uma ementa e escolha onde ela ficará disponível.</p></div>
          <button type="button" onClick={close} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100" aria-label="Fechar">Fechar</button>
        </header>
      )}
      <form onSubmit={salvar} className={`${inline ? embedded ? "space-y-5" : "space-y-5 px-4 pb-8 sm:px-8" : "max-h-[calc(94dvh-76px)] space-y-5 overflow-y-auto px-5 pb-[max(24px,env(safe-area-inset-bottom))] sm:px-7"}`}>
        {erro && <p role="alert" className="rounded-2xl bg-rose-50 px-4 py-3 text-sm font-bold text-rose-700">{erro}</p>}
        <section className="space-y-5 border-b border-gray-200 pb-6">
          <h3 className="text-base font-semibold text-gray-900">Identificação</h3>
          <div className="grid gap-5 sm:grid-cols-2">
            <label className="block space-y-2 text-sm font-medium text-gray-700">
              Ano
              <select
                required
                value={ano}
                onChange={(e) => setAno(e.target.value)}
                disabled={carregandoAnos || anosLetivos.length === 0}
                className={field}
              >
                <option value="">Selecione o ano do calendário</option>
                {[...anosLetivos].sort((a, b) => Number(b) - Number(a)).map((anoLetivo) => (
                  <option key={anoLetivo} value={anoLetivo}>{anoLetivo}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-2 text-sm font-medium text-gray-700">Matéria<select required value={materia} onChange={(e) => setMateria(e.target.value)} disabled={carregandoMaterias} className={field}><option value="">{carregandoMaterias ? "Carregando…" : "Selecione"}</option>{materias.map((item) => <option key={item.key} value={item.key}>{item.nome}</option>)}</select></label>
          </div>
          <label className="block space-y-2 text-sm font-medium text-gray-700">Nome do sincronismo<input required value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Química 2027" className={field} /></label>
        </section>

        <section className="space-y-5 border-b border-gray-200 pb-6">
          <div className="flex items-center gap-2"><MapPin size={18} className="text-gray-700" /><h3 className="text-base font-semibold text-gray-900">Unidades disponíveis</h3></div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {[["todas", "Todas"], ["uma", "Somente uma"], ["selecionadas", "Escolher várias"], ["todasMenos", "Todas menos uma"]].map(([value, label]) => <label key={value} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3 py-3 text-sm font-medium transition-colors ${modoUnidades === value ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"}`}><input type="radio" name="modo-unidades" checked={modoUnidades === value} onChange={() => setModoUnidades(value)} className="accent-black" />{label}</label>)}
          </div>
          {modoUnidades === "uma" && <select value={unidadeUnica} onChange={(e) => setUnidadeUnica(e.target.value)} className={field}><option value="">Selecione a unidade</option>{listaUnidades.map((u) => <option key={u} value={u}>{u}</option>)}</select>}
          {modoUnidades === "todasMenos" && <select value={unidadeExcluida} onChange={(e) => setUnidadeExcluida(e.target.value)} className={field}><option value="">Unidade que ficará de fora</option>{listaUnidades.map((u) => <option key={u} value={u}>{u}</option>)}</select>}
          {modoUnidades === "selecionadas" && <div className="grid max-h-48 grid-cols-1 gap-x-6 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">{listaUnidades.map((unidade) => <label key={unidade} className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-gray-100 px-2 py-2 text-sm text-gray-700"><input type="checkbox" checked={unidadesSelecionadas.includes(unidade)} onChange={() => setUnidadesSelecionadas((atual) => atual.includes(unidade) ? atual.filter((item) => item !== unidade) : [...atual, unidade])} className="h-4 w-4 accent-black" />{unidade}</label>)}</div>}
          {!listaUnidades.length && <p className="text-sm text-amber-800">Nenhuma unidade foi carregada. Confira a permissão de leitura da coleção unidades_db.</p>}
        </section>

        <label className="flex flex-col gap-3 border-b border-gray-200 pb-6 sm:flex-row sm:items-center"><span className="min-w-48"><span className="block text-sm font-semibold text-gray-900">Planilha de planejamento</span><span className="mt-1 block text-sm text-gray-500">Arquivo .xlsx ou .xls</span></span><input required type="file" accept=".xlsx,.xls" onChange={lerArquivo} className="min-w-0 flex-1 text-sm text-gray-700 file:mr-4 file:min-h-10 file:rounded-lg file:border-0 file:bg-gray-900 file:px-4 file:font-medium file:text-white hover:file:bg-gray-700" /></label>
        {!!guias.length && <section className="space-y-4 border-b border-gray-200 pb-6"><div className="flex items-center gap-2"><FileSpreadsheet size={18} className="text-gray-700" /><h3 className="text-base font-semibold text-gray-900">Atribua segmentos às guias <span className="font-normal text-gray-500">(opcional)</span></h3></div><p className="text-sm text-gray-500">Você pode deixar guias sem segmento para concluir depois.</p><div className="max-h-72 divide-y divide-gray-200 overflow-y-auto">{guias.map((guia, index) => <div key={`${guia.nome}-${index}`} className="py-4 first:pt-0"><p className="mb-3 truncate text-sm font-semibold text-gray-900">{guia.nome}</p><div className="grid grid-cols-1 gap-x-6 sm:grid-cols-2 lg:grid-cols-3">{opcoesSegmento.map((segmento) => { const marcado = guia.segmentos.includes(segmento); return <label key={segmento} className="flex min-h-10 cursor-pointer items-center gap-3 border-b border-gray-100 px-2 py-2 text-sm text-gray-700"><input type="checkbox" checked={marcado} onChange={() => setGuias((atuais) => atuais.map((item, i) => i === index ? { ...item, segmentos: marcado ? item.segmentos.filter((s) => s !== segmento) : [...item.segmentos, segmento] } : item))} className="h-4 w-4 accent-black" />{segmento}</label>; })}</div></div>)}</div></section>}
        <div className="flex justify-end"><button type="submit" disabled={salvando} className="min-h-11 w-full rounded-xl bg-gray-900 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto">{salvando ? "Salvando…" : "Salvar sincronismo"}</button></div>
      </form>
    </div>
  </div>;
}
