import { useState } from "react";
import * as XLSX from "xlsx";
import { serverTimestamp } from "firebase/firestore";
import { BookOpen, FileSpreadsheet, MapPin, Upload } from "lucide-react";
import { salvarSincronismo } from "../../../services/sincronismos";
import { useMaterias } from "../../../hooks/useMaterias";
import { useSegmentos } from "../../../hooks/useSegmentos";
import { useUnidades } from "../../../hooks/useUnidades";
import { useBottomSheet } from "../../../hooks/useBottomSheet";
import { permitirAcaoLocal } from "../../../utils/actionRateLimit";

const SERIES = ["1º ano", "2º ano", "3º ano", "4º ano", "5º ano", "6º ano", "7º ano", "8º ano", "9º ano", "1ª Série", "2ª Série", "3ª Série"];
const normalizar = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const field = "w-full rounded-2xl bg-[#f2f2f2] px-4 py-3 text-sm font-semibold outline-none transition focus:bg-yellow-50";

export default function SyncModal({ onClose, unidades = [] }) {
  const { closing, close } = useBottomSheet(onClose);
  const [nome, setNome] = useState("");
  const [ano, setAno] = useState("2027");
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
  const opcoesSegmento = segmentos.length ? segmentos.map((item) => item.nome) : SERIES;

  async function lerArquivo(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!permitirAcaoLocal("import-sync", 3000) || file.size > 10 * 1024 * 1024) { setErro("Aguarde antes de importar novamente e use um arquivo de até 10 MB."); event.target.value = ""; return; }
    setErro("");
    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: false });
      const novasGuias = workbook.SheetNames.map((sheetName) => ({
        nome: sheetName,
        segmentos: opcoesSegmento.filter((serie) => normalizar(serie) === normalizar(sheetName)),
        rows: XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, defval: "", raw: false }),
      }));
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
    if (!nome.trim() || !materia || !guias.length || guias.some((g) => !g.segmentos?.length) || !Number.isInteger(Number(ano)) || Number(ano) < 2026) {
      setErro("Informe o nome, a matéria e atribua cada guia a pelo menos um segmento.");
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

  return <div className={`bottom-sheet-backdrop fixed inset-0 z-[100] flex items-end justify-center bg-gray-950/35 backdrop-blur-sm ${closing ? "is-closing" : ""}`} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
    <div className={`bottom-sheet-panel max-h-[94dvh] w-full max-w-3xl overflow-hidden rounded-t-[28px] border border-gray-100 bg-white shadow-[0_-12px_40px_rgba(0,0,0,0.12)] ${closing ? "is-closing" : ""}`} onClick={(event) => event.stopPropagation()}>
      <header className="flex items-center gap-3 px-5 pb-4 pt-5 sm:px-7">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-pensi-yellow"><BookOpen size={21} /></div>
        <div className="min-w-0 flex-1"><h2 className="text-lg font-black">Novo sincronismo</h2><p className="text-xs text-gray-500">Cadastre uma ementa e escolha onde ela ficará disponível.</p></div>
        <button type="button" onClick={close} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100" aria-label="Fechar">Fechar</button>
      </header>
      <form onSubmit={salvar} className="max-h-[calc(94dvh-76px)] space-y-5 overflow-y-auto px-5 pb-[max(24px,env(safe-area-inset-bottom))] sm:px-7">
        {erro && <p role="alert" className="rounded-2xl bg-rose-50 px-4 py-3 text-sm font-bold text-rose-700">{erro}</p>}
        <section className="space-y-3 rounded-3xl bg-[#f8f8f8] p-4 sm:p-5">
          <h3 className="text-xs font-black uppercase tracking-wide">Identificação</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs font-bold text-gray-600">Ano<input type="number" min="2026" step="1" required value={ano} onChange={(e) => setAno(e.target.value)} className={field} /></label>
            <label className="space-y-1 text-xs font-bold text-gray-600">Matéria<select required value={materia} onChange={(e) => setMateria(e.target.value)} disabled={carregandoMaterias} className={field}><option value="">{carregandoMaterias ? "Carregando…" : "Selecione"}</option>{materias.map((item) => <option key={item.key} value={item.key}>{item.nome}</option>)}</select></label>
          </div>
          <label className="block space-y-1 text-xs font-bold text-gray-600">Nome do sincronismo<input required value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Química 2027" className={field} /></label>
        </section>

        <section className="space-y-3 rounded-3xl bg-[#f8f8f8] p-4 sm:p-5">
          <div className="flex items-center gap-2"><MapPin size={17} /><h3 className="text-xs font-black uppercase tracking-wide">Unidades disponíveis</h3></div>
          <div className="grid gap-2 sm:grid-cols-3">
            {[["todas", "Todas"], ["uma", "Somente uma"], ["selecionadas", "Escolher várias"], ["todasMenos", "Todas menos uma"]].map(([value, label]) => <label key={value} className={`flex cursor-pointer items-center gap-2 rounded-2xl px-3 py-3 text-xs font-bold ${modoUnidades === value ? "bg-pensi-yellow" : "bg-white"}`}><input type="radio" name="modo-unidades" checked={modoUnidades === value} onChange={() => setModoUnidades(value)} className="accent-black" />{label}</label>)}
          </div>
          {modoUnidades === "uma" && <select value={unidadeUnica} onChange={(e) => setUnidadeUnica(e.target.value)} className={field}><option value="">Selecione a unidade</option>{listaUnidades.map((u) => <option key={u} value={u}>{u}</option>)}</select>}
          {modoUnidades === "todasMenos" && <select value={unidadeExcluida} onChange={(e) => setUnidadeExcluida(e.target.value)} className={field}><option value="">Unidade que ficará de fora</option>{listaUnidades.map((u) => <option key={u} value={u}>{u}</option>)}</select>}
          {modoUnidades === "selecionadas" && <div className="grid max-h-40 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">{listaUnidades.map((unidade) => <label key={unidade} className="flex cursor-pointer items-center gap-2 rounded-xl bg-white px-3 py-2.5 text-xs font-semibold"><input type="checkbox" checked={unidadesSelecionadas.includes(unidade)} onChange={() => setUnidadesSelecionadas((atual) => atual.includes(unidade) ? atual.filter((item) => item !== unidade) : [...atual, unidade])} className="accent-black" />{unidade}</label>)}</div>}
          {!listaUnidades.length && <p className="text-xs text-amber-800">Nenhuma unidade foi carregada. Confira a permissão de leitura da coleção unidades_db.</p>}
        </section>

        <label className="flex cursor-pointer items-center gap-3 rounded-3xl bg-[#f8f8f8] p-4"><span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white"><Upload size={18} /></span><span className="min-w-0 flex-1"><span className="block text-xs font-black uppercase">Planilha de planejamento</span><span className="block text-xs text-gray-500">Arquivo .xlsx ou .xls</span></span><input required type="file" accept=".xlsx,.xls" onChange={lerArquivo} className="w-40 text-[10px]" /></label>
        {!!guias.length && <section className="space-y-3 rounded-3xl bg-[#f8f8f8] p-4 sm:p-5"><div className="flex items-center gap-2"><FileSpreadsheet size={17} /><h3 className="text-xs font-black uppercase">Atribua segmentos às guias</h3></div><div className="max-h-64 space-y-3 overflow-y-auto pr-1">{guias.map((guia, index) => <div key={`${guia.nome}-${index}`} className="rounded-2xl bg-white p-3"><p className="mb-2 truncate text-sm font-bold">{guia.nome}</p><div className="grid grid-cols-1 gap-1 sm:grid-cols-2">{opcoesSegmento.map((segmento) => { const marcado = guia.segmentos.includes(segmento); return <label key={segmento} className={`flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold ${marcado ? "bg-yellow-100" : "bg-[#f7f7f7]"}`}><input type="checkbox" checked={marcado} onChange={() => setGuias((atuais) => atuais.map((item, i) => i === index ? { ...item, segmentos: marcado ? item.segmentos.filter((s) => s !== segmento) : [...item.segmentos, segmento] } : item))} className="accent-black" />{segmento}</label>; })}</div></div>)}</div></section>}
        <button type="submit" disabled={salvando} className="w-full rounded-2xl bg-pensi-yellow px-4 py-4 text-xs font-black uppercase disabled:opacity-50">{salvando ? "Salvando…" : "Salvar sincronismo"}</button>
      </form>
    </div>
  </div>;
}
