/**
 * Códigos de acesso que o barbeiro passa para o cliente:
 *  - "VIP-XXXXXX"   → cliente VIP (ver vip.ts)
 *  - "PLANO-XXXXXX" → libera o plano mensal da assinatura
 * Sem 0/O, 1/I/L: fácil de ler e ditar pelo WhatsApp.
 */
import { randomInt } from 'node:crypto';

export type PrefixoCodigo = 'VIP' | 'PLANO';

const ALFABETO = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const TAMANHO = 6;
const REGEX = new RegExp(`^(VIP|PLANO)-[${ALFABETO}]{${TAMANHO}}$`);

export function gerarCodigoAcesso(prefixo: PrefixoCodigo, sortear: (max: number) => number = randomInt): string {
  let s = '';
  for (let i = 0; i < TAMANHO; i++) s += ALFABETO[sortear(ALFABETO.length)];
  return `${prefixo}-${s}`;
}

export function codigoComFormatoValido(codigo: string): boolean {
  return REGEX.test(codigo);
}

/**
 * Lê o que o cliente digitou e devolve os códigos possíveis, já no formato
 * gravado. "vip 7k3qx2" → ["VIP-7K3QX2"]; só "7k3qx2" → VIP e PLANO.
 */
export function lerCodigoDigitado(entrada: string): string[] {
  const limpo = entrada.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (limpo.length > 20) return [];
  const candidatos = limpo.startsWith('PLANO')
    ? [`PLANO-${limpo.slice(5)}`]
    : limpo.startsWith('VIP')
      ? [`VIP-${limpo.slice(3)}`]
      : [`VIP-${limpo}`, `PLANO-${limpo}`];
  return candidatos.filter(codigoComFormatoValido);
}
