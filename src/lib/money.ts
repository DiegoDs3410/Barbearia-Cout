const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** 13000 → "R$ 130,00" */
export function formatarBRL(centavos: number): string {
  return BRL.format(centavos / 100);
}

/** 13000 → "130.00" (formato exigido no campo 54 do BR Code). Só aritmética inteira. */
export function centavosParaDecimal(centavos: number): string {
  if (!Number.isInteger(centavos) || centavos < 0) {
    throw new Error(`Valor em centavos inválido: ${centavos}`);
  }
  return `${Math.floor(centavos / 100)}.${String(centavos % 100).padStart(2, '0')}`;
}
