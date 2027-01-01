'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { COOKIE_ADMIN, SESSAO_ADMIN_SEGUNDOS, adminConfigurado, senhaAdminCorreta, tokenSessaoAdmin } from '@/lib/auth';

export interface EstadoLogin {
  erro?: string;
}

export async function entrarAdmin(_anterior: EstadoLogin, formData: FormData): Promise<EstadoLogin> {
  const senha = formData.get('senha');
  if (!adminConfigurado()) return { erro: 'Painel sem senha configurada (defina ADMIN_PASSWORD na hospedagem).' };
  if (typeof senha !== 'string' || senha.length === 0) return { erro: 'Digite a senha.' };
  if (senha.length > 200 || !senhaAdminCorreta(senha)) {
    // Pequeno atraso contra tentativa e erro.
    await new Promise((r) => setTimeout(r, 600));
    return { erro: 'Senha incorreta.' };
  }
  (await cookies()).set(COOKIE_ADMIN, tokenSessaoAdmin(), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/admin',
    maxAge: SESSAO_ADMIN_SEGUNDOS,
  });
  redirect('/admin');
}

export async function sairAdmin(): Promise<void> {
  (await cookies()).delete({ name: COOKIE_ADMIN, path: '/admin' });
  redirect('/admin/login');
}
