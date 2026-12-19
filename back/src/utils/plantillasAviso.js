export function formatearPlantilla(texto, variables = {}) {
  let r = String(texto || '');
  for (const [k, v] of Object.entries(variables)) {
    r = r.replaceAll(`{${k}}`, v === null || v === undefined ? '' : String(v));
  }
  // Variables sin dato se quitan, salvo {pin}, que se sustituye al enviar
  r = r.replace(/\{(?!pin\})[a-z_]+\}/g, '');
  return r.replace(/\n{3,}/g, '\n\n').trim();
}