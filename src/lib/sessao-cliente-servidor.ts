/** Lê a sessão do cliente a partir do cookie — SOMENTE SERVIDOR. */
import 'server-only';
import { cookies } from 'next/headers';
import { COOKIE_CLIENTE, lerTokenCliente, type SessaoCliente } from '@/lib/sessao-cliente';

export async function lerSessaoCliente(): Promise<SessaoCliente | null> {
  return lerTokenCliente((await cookies()).get(COOKIE_CLIENTE)?.value);
}
