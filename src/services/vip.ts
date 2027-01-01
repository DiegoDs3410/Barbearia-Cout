/**
 * Clientes VIP — SOMENTE SERVIDOR.
 * O barbeiro cadastra nome + WhatsApp no /admin e o sistema gera um código
 * único (ex.: "VIP-7K3QX2"). O cliente entra no site digitando esse código.
 */
import 'server-only';
import { normalizarWhatsapp, whatsappValido } from '@/lib/phone';
import type { ClienteVip } from '@/types/models';
import { codigoComFormatoValido, gerarCodigoAcesso, lerCodigoDigitado } from './codigo-acesso';
import { getRepositorio } from './repositorio';

export const gerarCodigoVip = () => gerarCodigoAcesso('VIP');

export async function listarClientesVip(): Promise<ClienteVip[]> {
  return (await getRepositorio()).listarClientesVip();
}

/** Cadastra e gera um código que ainda não existe. */
export async function criarClienteVip(dados: { nome: string; whatsapp: string; observacao?: string }): Promise<ClienteVip> {
  const nome = dados.nome.trim().replace(/\s+/g, ' ');
  if (nome.length < 2) throw new Error('Informe o nome');
  if (nome.length > 80) throw new Error('Nome muito longo');
  if (!whatsappValido(dados.whatsapp)) throw new Error('Informe um WhatsApp válido com DDD');
  const observacao = dados.observacao?.trim().slice(0, 200) || undefined;
  const repo = await getRepositorio();
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const codigo = gerarCodigoVip();
    if (await repo.getClienteVipPorCodigo(codigo)) continue;
    return repo.inserirClienteVip({ nome, whatsapp: normalizarWhatsapp(dados.whatsapp), codigo, ativo: true, observacao });
  }
  throw new Error('Não foi possível gerar um código agora. Tente de novo.');
}

export async function definirVipAtivo(id: string, ativo: boolean): Promise<ClienteVip> {
  const repo = await getRepositorio();
  if (!(await repo.getClienteVip(id))) throw new Error('Cliente VIP não encontrado');
  return repo.atualizarClienteVip(id, { ativo });
}

/** Gera um código novo (o antigo deixa de funcionar). */
export async function trocarCodigoVip(id: string): Promise<ClienteVip> {
  const repo = await getRepositorio();
  if (!(await repo.getClienteVip(id))) throw new Error('Cliente VIP não encontrado');
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const codigo = gerarCodigoVip();
    if (await repo.getClienteVipPorCodigo(codigo)) continue;
    return repo.atualizarClienteVip(id, { codigo });
  }
  throw new Error('Não foi possível gerar um código agora. Tente de novo.');
}

export async function removerClienteVip(id: string): Promise<void> {
  await (await getRepositorio()).removerClienteVip(id);
}

/** Login VIP: devolve o cliente se o código existir e estiver ativo. */
export async function entrarComCodigoVip(entrada: string): Promise<ClienteVip | null> {
  const codigo = lerCodigoDigitado(entrada).find((c) => c.startsWith('VIP-'));
  if (!codigo || !codigoComFormatoValido(codigo)) return null;
  const vip = await (await getRepositorio()).getClienteVipPorCodigo(codigo);
  return vip && vip.ativo ? vip : null;
}

/** O VIP guardado no login ainda está ativo? */
export async function vipAtivo(id: string): Promise<boolean> {
  const vip = await (await getRepositorio()).getClienteVip(id);
  return !!vip?.ativo;
}
