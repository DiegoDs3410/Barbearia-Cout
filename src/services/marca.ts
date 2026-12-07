/**
 * Nome da barbearia para Server Components e metadados (título da aba).
 * Cacheado (Cache Components) e invalidado com updateTag(TAG_CONFIGURACOES)
 * quando o barbeiro salva os ajustes gerais no /admin.
 */
import 'server-only';
import { cacheLife, cacheTag } from 'next/cache';
import { BARBEARIA } from '@/lib/config';
import { getNomeBarbearia } from './storage';

export const TAG_CONFIGURACOES = 'configuracoes';

export async function nomeBarbeariaCache(): Promise<string> {
  'use cache';
  cacheTag(TAG_CONFIGURACOES);
  cacheLife('hours');
  try {
    return await getNomeBarbearia();
  } catch (e) {
    // Banco fora do ar (ou indisponível no build): segue com o nome padrão.
    console.error('[marca] não foi possível ler o nome da barbearia', e);
    return BARBEARIA.nome;
  }
}
