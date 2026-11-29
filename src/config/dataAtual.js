// Altere para true e edite DATA_TESTE para simular outra data nas telas e nos checks.
export const USAR_DATA_TESTE = falseremo;
export const DATA_TESTE = "2026-11-29";

export function obterDataAtual() {
  const agoraReal = new Date();
  if (!USAR_DATA_TESTE) return agoraReal;

  const correspondencia = String(DATA_TESTE).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!correspondencia) return agoraReal;

  const [ano, mes, dia] = correspondencia.slice(1).map(Number);
  const simulada = new Date(ano, mes - 1, dia, agoraReal.getHours(), agoraReal.getMinutes(), agoraReal.getSeconds(), agoraReal.getMilliseconds());
  if (simulada.getFullYear() !== ano || simulada.getMonth() !== mes - 1 || simulada.getDate() !== dia) return agoraReal;
  return simulada;
}

export function obterLimiteDePendencias(hoje = obterDataAtual()) {
  const data = new Date(hoje);
  data.setHours(12, 0, 0, 0);
  const diasDesdeSabado = (data.getDay() + 1) % 7;
  data.setDate(data.getDate() - diasDesdeSabado);
  return dataLocalString(data);
}

export function dataLocalString(data) {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const dia = String(data.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}
