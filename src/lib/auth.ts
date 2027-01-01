/**
 * Autenticação simples do /admin (CLAUDE.md §5) — SOMENTE SERVIDOR.
 * A senha (ADMIN_PASSWORD, sem valor padrão) nunca vai para o navegador:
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

/** Sem ADMIN_PASSWORD definida (ou curta demais), ninguém entra no /admin. */
export function adminConfigurado(): boolean {
  return getAdminPassword().length >= 4;
}

export function senhaAdminCorreta(senha: string): boolean {
  return adminConfigurado() && comparaSeguro(senha, getAdminPassword());
}

export async function adminAutenticado(): Promise<boolean> {
  if (!adminConfigurado()) return false;
  const valor = (await cookies()).get(COOKIE_ADMIN)?.value;
  return !!valor && comparaSeguro(valor, tokenSessaoAdmin());
}
