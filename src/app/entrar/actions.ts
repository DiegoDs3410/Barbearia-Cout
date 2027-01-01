'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { zNome, zWhatsapp } from '@/app/actions/comum';
import { normalizarWhatsapp } from '@/lib/phone';
import { COOKIE_CLIENTE, SESSAO_CLIENTE_SEGUNDOS, criarTokenCliente, lerTokenCliente, type SessaoCliente } from '@/lib/sessao-cliente';

export interface EstadoEntrar {
  erro?: string;
}

/** Só aceita caminhos internos (evita redirecionar para outro site). */
function destinoSeguro(volta: FormDataEntryValue | null): string {
  if (typeof volta !== 'string' || !volta.startsWith('/') || volta.startsWith('//') || volta.startsWith('/\\')) return '/';
  if (volta.startsWith('/entrar')) return '/';
  return volta.slice(0, 500);
}

export async function entrarCliente(_anterior: EstadoEntrar, formData: FormData): Promise<EstadoEntrar> {
  const nome = zNome.safeParse(formData.get('nome'));
  if (!nome.success) return { erro: nome.error.issues[0]?.message ?? 'Informe o nome' };
  const whatsapp = zWhatsapp.safeParse(formData.get('whatsapp'));
  if (!whatsapp.success) return { erro: whatsapp.error.issues[0]?.message ?? 'Informe um WhatsApp válido' };

  const token = await criarTokenCliente({ nome: nome.data.replace(/\s+/g, ' '), whatsapp: normalizarWhatsapp(whatsapp.data) });
  (await cookies()).set(COOKIE_CLIENTE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSAO_CLIENTE_SEGUNDOS,
  });
  redirect(destinoSeguro(formData.get('volta')));
}

export async function sairCliente(): Promise<void> {
  (await cookies()).delete({ name: COOKIE_CLIENTE, path: '/' });
  redirect('/entrar');
}

/** Nome e WhatsApp de quem está logado (para preencher os formulários). */
export async function sessaoClienteAction(): Promise<SessaoCliente | null> {
  return lerTokenCliente((await cookies()).get(COOKIE_CLIENTE)?.value);
}
