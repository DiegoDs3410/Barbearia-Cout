/**
 * Autenticação simples do /admin (CLAUDE.md §5) — SOMENTE SERVIDOR.
 * A senha (ADMIN_PASSWORD, padrão '1234' em dev) nunca vai para o navegador:
 * o cookie httpOnly guarda apenas um HMAC derivado dela.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { getAdminPassword } from '@/lib/config';

export const COOKIE_ADMIN = 'cout_admin';
/** 12 horas */
export const SESSAO_ADMIN_SEGUNDOS = 60 * 60 * 12;

/** Token da sessão: muda automaticamente se a senha mudar (sessões antigas caem). */
export function tokenSessaoAdmin(): string {
  return createHmac('sha256', getAdminPassword()).update('barbearia-cout:admin-session:v1').digest('hex');
}

export function comparaSeguro(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export function senhaAdminCorreta(senha: string): boolean {
  return comparaSeguro(senha, getAdminPassword());
}

export async function adminAutenticado(): Promise<boolean> {
  const valor = (await cookies()).get(COOKIE_ADMIN)?.value;
  return !!valor && comparaSeguro(valor, tokenSessaoAdmin());
}
