'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { zNome, zWhatsapp } from '@/app/actions/comum';
import { normalizarWhatsapp } from '@/lib/phone';
import { COOKIE_CLIENTE, SESSAO_CLIENTE_SEGUNDOS, criarTokenCliente, type SessaoCliente } from '@/lib/sessao-cliente';
import { lerSessaoCliente } from '@/lib/sessao-cliente-servidor';
import { lerCodigoDigitado } from '@/services/codigo-acesso';
import { getAssinaturaAtivaPorCodigo } from '@/services/storage';
import { entrarComCodigoVip, vipAtivo } from '@/services/vip';

export interface EstadoEntrar {
  erro?: string;
}

/** Quem está logado, como os componentes enxergam. */
export interface ClienteLogado {
  nome: string;
  whatsapp: string;
  /** true só se entrou com código VIP e o cadastro continua ativo. */
  vip: boolean;
}

/** Só aceita caminhos internos (evita redirecionar para outro site). */
function destinoSeguro(volta: FormDataEntryValue | null): string {
  if (typeof volta !== 'string' || !volta.startsWith('/') || volta.startsWith('//') || volta.startsWith('/\\')) return '/';
  if (volta.startsWith('/entrar')) return '/';
  return volta.slice(0, 500);
}

async function gravarSessao(sessao: SessaoCliente): Promise<void> {
  (await cookies()).set(COOKIE_CLIENTE, await criarTokenCliente(sessao), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSAO_CLIENTE_SEGUNDOS,
  });
}

export async function entrarCliente(_anterior: EstadoEntrar, formData: FormData): Promise<EstadoEntrar> {
  const nome = zNome.safeParse(formData.get('nome') ?? '');
  if (!nome.success) return { erro: nome.error.issues[0]?.message ?? 'Informe o nome' };
  const whatsapp = zWhatsapp.safeParse(formData.get('whatsapp') ?? '');
  if (!whatsapp.success) return { erro: whatsapp.error.issues[0]?.message ?? 'Informe um WhatsApp válido' };

  await gravarSessao({ nome: nome.data.replace(/\s+/g, ' '), whatsapp: normalizarWhatsapp(whatsapp.data) });
  redirect(destinoSeguro(formData.get('volta')));
}

/**
 * "Tenho um código": entra com o código que o barbeiro passou.
 *  - VIP-XXXXXX   → cliente VIP (nome e WhatsApp do cadastro VIP);
 *  - PLANO-XXXXXX → libera o plano (nome e WhatsApp da assinatura).
 * Se já havia login com o mesmo WhatsApp, mantém o que ele já tinha liberado.
 */
export async function entrarComCodigo(_anterior: EstadoEntrar, formData: FormData): Promise<EstadoEntrar> {
  const entrada = formData.get('codigo');
  if (typeof entrada !== 'string' || entrada.trim().length === 0) return { erro: 'Digite seu código.' };
  let nova: SessaoCliente | null = null;
  try {
    const atual = await lerSessaoCliente();
    for (const codigo of lerCodigoDigitado(entrada)) {
      if (codigo.startsWith('VIP-')) {
        const vip = await entrarComCodigoVip(codigo);
        if (vip) {
          const manter = atual?.whatsapp === vip.whatsapp ? { assinaturaId: atual.assinaturaId } : {};
          nova = { nome: vip.nome, whatsapp: vip.whatsapp, vipId: vip.id, ...manter };
          break;
        }
      } else {
        const a = await getAssinaturaAtivaPorCodigo(codigo);
        if (a) {
          const manter = atual?.whatsapp === a.whatsapp ? { vipId: atual.vipId } : {};
          nova = { nome: a.nome, whatsapp: a.whatsapp, assinaturaId: a.id, ...manter };
          break;
        }
      }
    }
  } catch {
    return { erro: 'Não foi possível conferir o código agora. Tente de novo.' };
  }
  if (!nova) {
    // Pequeno atraso contra tentativa e erro.
    await new Promise((r) => setTimeout(r, 800));
    return { erro: 'Código não encontrado ou plano vencido. Confira com o barbeiro.' };
  }
  await gravarSessao(nova);
  redirect(destinoSeguro(formData.get('volta')));
}

export async function sairCliente(): Promise<void> {
  (await cookies()).delete({ name: COOKIE_CLIENTE, path: '/' });
  redirect('/entrar');
}

/** Nome, WhatsApp e se é VIP (para os formulários e selos). */
export async function sessaoClienteAction(): Promise<ClienteLogado | null> {
  const s = await lerSessaoCliente();
  if (!s) return null;
  let vip = false;
  if (s.vipId) {
    try {
      vip = await vipAtivo(s.vipId);
    } catch {
      vip = false;
    }
  }
  return { nome: s.nome, whatsapp: s.whatsapp, vip };
}
