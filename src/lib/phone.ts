/**
 * Normaliza WhatsApp para apenas dígitos com DDI 55.
 * Use SEMPRE este helper em busca, cadastro e links.
 *   "(33) 98888-7777" → "5533988887777"
 *   "+55 33 98888-7777" → "5533988887777"
 */
export function normalizarWhatsapp(entrada: string): string {
  let digitos = entrada.replace(/\D/g, '');
  if (digitos.startsWith('0')) digitos = digitos.replace(/^0+/, '');
  if (digitos.length === 10 || digitos.length === 11) digitos = `55${digitos}`;
  return digitos;
}

/** Válido = 55 + DDD (2) + 8 ou 9 dígitos. */
export function whatsappValido(entrada: string): boolean {
  return /^55\d{10,11}$/.test(normalizarWhatsapp(entrada));
}

/**
 * Máscara enquanto digita (sem DDI): "33988887777" → "(33) 98888-7777".
 * Aceita colar "+55 33 9…" (remove o 55 inicial quando sobra número demais).
 */
export function mascararTelefone(entrada: string): string {
  let d = entrada.replace(/\D/g, '');
  if (d.length > 11 && d.startsWith('55')) d = d.slice(2);
  d = d.slice(0, 11);
  if (d.length === 0) return '';
  if (d.length <= 2) return `(${d}`;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/** "5533988887777" → "(33) 98888-7777" */
export function formatarWhatsapp(entrada: string): string {
  const d = normalizarWhatsapp(entrada).replace(/^55/, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return entrada;
}
