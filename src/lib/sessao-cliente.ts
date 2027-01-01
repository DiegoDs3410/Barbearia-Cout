/**
 * Sessão do cliente (nome + WhatsApp), guardada num cookie httpOnly assinado.
 * Usa Web Crypto (HMAC-SHA256), então funciona no proxy e nas Server Actions.
 *
 * Atenção: não há verificação do número (sem código por SMS/WhatsApp).
 * Quem digitar o número de outra pessoa entra como ela. O cookie assinado só
 * impede que alguém edite o cookie à mão depois de entrar.
 */
import { getAdminPassword } from '@/lib/config';

export const COOKIE_CLIENTE = 'cout_cliente';
/** 180 dias */
export const SESSAO_CLIENTE_SEGUNDOS = 60 * 60 * 24 * 180;

export interface SessaoCliente {
  nome: string;
  /** Apenas dígitos, com DDI 55. */
  whatsapp: string;
  /** Presente quando entrou com código VIP (id do cadastro). */
  vipId?: string;
  /** Presente quando digitou o código do plano (id da assinatura). */
  assinaturaId?: string;
}

const encoder = new TextEncoder();

function segredo(): string {
  // Como o login não verifica o número, a assinatura só impede editar o cookie à mão;
  // por isso um valor fixo de reserva é aceitável quando nenhuma variável existe.
  return process.env.SESSAO_CLIENTE_SECRET || `barbearia-cout:cliente:${getAdminPassword() || 'sem-segredo'}`;
}

function paraBase64Url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function deBase64Url(texto: string): Uint8Array {
  const b64 = texto.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function assinar(dados: string, chave: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', encoder.encode(chave), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, encoder.encode(dados));
  return paraBase64Url(new Uint8Array(sig));
}

function iguais(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}

/** Gera o valor do cookie: "<dados>.<assinatura>". */
export async function criarTokenCliente(sessao: SessaoCliente, chave: string = segredo()): Promise<string> {
  const dados = paraBase64Url(encoder.encode(JSON.stringify({
      n: sessao.nome,
      w: sessao.whatsapp,
      ...(sessao.vipId ? { v: sessao.vipId } : {}),
      ...(sessao.assinaturaId ? { a: sessao.assinaturaId } : {}),
    })));
  return `${dados}.${await assinar(dados, chave)}`;
}

/** Lê e confere o cookie. Devolve null se estiver ausente, alterado ou inválido. */
export async function lerTokenCliente(token: string | undefined, chave: string = segredo()): Promise<SessaoCliente | null> {
  if (!token || token.length > 1000) return null;
  const [dados, sig, ...resto] = token.split('.');
  if (!dados || !sig || resto.length) return null;
  try {
    if (!iguais(sig, await assinar(dados, chave))) return null;
    const obj = JSON.parse(new TextDecoder().decode(deBase64Url(dados))) as { n?: unknown; w?: unknown; v?: unknown; a?: unknown };
    if (typeof obj.n !== 'string' || typeof obj.w !== 'string') return null;
    if (!/^55\d{10,11}$/.test(obj.w) || obj.n.trim().length < 2) return null;
    if (obj.v !== undefined && (typeof obj.v !== 'string' || obj.v.length > 64)) return null;
    if (obj.a !== undefined && (typeof obj.a !== 'string' || obj.a.length > 64)) return null;
    return {
      nome: obj.n,
      whatsapp: obj.w,
      ...(typeof obj.v === 'string' ? { vipId: obj.v } : {}),
      ...(typeof obj.a === 'string' ? { assinaturaId: obj.a } : {}),
    };
  } catch {
    return null;
  }
}
