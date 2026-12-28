import { obterDataAtual } from "../config/dataAtual";

export function normalizarAnoLetivo(valor) {
  const ano = Number(String(valor || "").trim());
  return Number.isInteger(ano) && ano >= 2000 && ano <= 2100 ? String(ano) : "";
}

export function obterAnoLetivoAtual() {
  return String(obterDataAtual().getFullYear());
}

export function obterAnosDisponiveis(anoAtual = obterAnoLetivoAtual()) {
  const ano = Number(anoAtual);
  return [
    String(ano - 1),
    String(ano),
    String(ano + 1),
    String(ano + 2),
  ];
}

export function registroPertenceAoAno(registro, anoLetivo) {
  const ano = normalizarAnoLetivo(anoLetivo);
  const anoRegistro = normalizarAnoLetivo(registro?.anoLetivo);
  return !anoRegistro ? ano === obterAnoLetivoAtual() : anoRegistro === ano;
}

export function filtrarRegistrosPorAno(lista, anoLetivo, obterDados = (item) => item) {
  const ano = normalizarAnoLetivo(anoLetivo);
  const registros = Array.isArray(lista) ? lista : [];
  const doAno = registros.filter((item) => normalizarAnoLetivo(obterDados(item)?.anoLetivo) === ano);
  if (doAno.length) return doAno;
  return ano === obterAnoLetivoAtual()
    ? registros.filter((item) => !normalizarAnoLetivo(obterDados(item)?.anoLetivo))
    : [];
}

export function obterValorPorAno(mapa, anoLetivo, fallback) {
  if (!mapa || typeof mapa !== "object" || Array.isArray(mapa)) return fallback;
  const ano = normalizarAnoLetivo(anoLetivo);
  return Object.prototype.hasOwnProperty.call(mapa, ano) ? mapa[ano] : fallback;
}
