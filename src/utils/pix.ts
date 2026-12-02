/**
 * Gerador de payload Pix estático (BR Code / EMV-MPM) — sem dependências.
 * Especificação: Manual de Padrões para Iniciação do Pix (Banco Central).
 * Cada campo = ID (2) + tamanho (2, zero-padded) + valor.
 */
import { centavosParaDecimal } from '@/lib/money';

export interface PixPayloadInput {
  /** Chave Pix (CPF/CNPJ/telefone/e-mail/aleatória). CPF/CNPJ podem vir formatados. */
  chave: string;
  /** Nome do recebedor (≤ 25 caracteres após remover acentos). */
  nome: string;
  /** Cidade do recebedor (≤ 15 caracteres após remover acentos). */
  cidade: string;
  /** Valor em centavos (ex.: 13000 → "130.00"). Omitir = valor livre. */
  valorCentavos?: number;
  /** TxID alfanumérico ≤ 25. Padrão "***" (Pix estático sem identificador). */
  txid?: string;
}

/** Monta um campo TLV do EMV. */
export function campoEMV(id: string, valor: string): string {
  if (valor.length > 99) throw new Error(`Campo ${id} excede 99 caracteres`);
  return `${id}${String(valor.length).padStart(2, '0')}${valor}`;
}

/** CRC16-CCITT-FALSE (poly 0x1021, init 0xFFFF), hex MAIÚSCULO com 4 dígitos. */
export function crc16(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** Remove acentos/caracteres especiais e coloca em maiúsculas. */
export function sanitizarTexto(texto: string, max: number): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
    .slice(0, max);
}

/**
 * CPF/CNPJ (com ou sem pontuação) → apenas dígitos.
 * Telefone ("+55…"), e-mail e chave aleatória são mantidos (sem espaços).
 */
export function normalizarChavePix(chave: string): string {
  const limpa = chave.trim();
  if (/^[\d.\-/ ]+$/.test(limpa)) {
    const digitos = limpa.replace(/\D/g, '');
    if (digitos.length === 11 || digitos.length === 14) return digitos;
  }
  return limpa.replace(/\s/g, '');
}

function sanitizarTxid(txid: string | undefined): string {
  if (!txid || txid === '***') return '***';
  const limpo = txid.replace(/[^A-Za-z0-9]/g, '').slice(0, 25);
  return limpo || '***';
}

/** Gera o "Pix Copia e Cola" (mesmo conteúdo do QR Code). */
export function gerarPayloadPix(input: PixPayloadInput): string {
  const chave = normalizarChavePix(input.chave);
  if (!chave) throw new Error('Chave Pix vazia');
  const nome = sanitizarTexto(input.nome, 25);
  const cidade = sanitizarTexto(input.cidade, 15);
  if (!nome) throw new Error('Nome do recebedor vazio');
  if (!cidade) throw new Error('Cidade do recebedor vazia');

  const merchantAccount = campoEMV('00', 'br.gov.bcb.pix') + campoEMV('01', chave);

  let payload =
    campoEMV('00', '01') +
    campoEMV('26', merchantAccount) +
    campoEMV('52', '0000') +
    campoEMV('53', '986');

  if (input.valorCentavos !== undefined && input.valorCentavos > 0) {
    payload += campoEMV('54', centavosParaDecimal(input.valorCentavos));
  }

  payload +=
    campoEMV('58', 'BR') +
    campoEMV('59', nome) +
    campoEMV('60', cidade) +
    campoEMV('62', campoEMV('05', sanitizarTxid(input.txid)));

  payload += '6304';
  return payload + crc16(payload);
}

/** Lê os campos TLV de primeiro nível (útil para testes e depuração). */
export function lerCamposEMV(payload: string): Record<string, string> {
  const campos: Record<string, string> = {};
  let i = 0;
  while (i < payload.length) {
    const id = payload.slice(i, i + 2);
    const tam = Number(payload.slice(i + 2, i + 4));
    if (!/^\d{2}$/.test(id) || Number.isNaN(tam)) throw new Error(`TLV inválido na posição ${i}`);
    campos[id] = payload.slice(i + 4, i + 4 + tam);
    i += 4 + tam;
  }
  return campos;
}

/** Confere se o CRC do payload está correto. */
export function validarPayloadPix(payload: string): boolean {
  if (payload.length < 8 || payload.slice(-8, -4) !== '6304') return false;
  return crc16(payload.slice(0, -4)) === payload.slice(-4);
}
