import type { Plano, PlanoId, ServicoAvulso, ServicoBase } from '@/types/models';

/**
 * Planos oficiais iniciais (CLAUDE.md §4.3). Preços em centavos.
 * Fonte do seed e fallback quando o banco ainda não tem planos — depois disso
 * os planos (inclusive novos) são editados no /admin.
 */
export const PLANOS: readonly Plano[] = [
  { id: 'BRONZE', nome: 'Bronze', precoCentavos: 9000, servicos: ['CABELO'], creditosPorCiclo: 4, cor: '#CD7F32', ativo: true },
  { id: 'PRATA', nome: 'Prata', precoCentavos: 10000, servicos: ['CABELO', 'SOBRANCELHA'], creditosPorCiclo: 4, cor: '#C0C0C0', ativo: true },
  { id: 'OURO', nome: 'Ouro', precoCentavos: 13000, servicos: ['CABELO', 'BARBA', 'SOBRANCELHA'], creditosPorCiclo: 4, cor: '#D4AF37', ativo: true },
  { id: 'DIAMANTE', nome: 'Diamante', precoCentavos: 20000, servicos: ['CABELO', 'BARBA', 'SOBRANCELHA'], creditosPorCiclo: 8, cor: '#E0F2FE', ativo: true },
];

/** Plano oficial inicial (apenas os 4 do seed). */
export function getPlano(id: PlanoId): Plano {
  const plano = PLANOS.find((p) => p.id === id);
  if (!plano) throw new Error(`Plano desconhecido: ${id}`);
  return plano;
}

/** Nomes dos serviços base iniciais (fallback quando o catálogo não está à mão). */
export const NOMES_SERVICOS: Readonly<Record<string, string>> = {
  CABELO: 'Cabelo',
  BARBA: 'Barba',
  SOBRANCELHA: 'Sobrancelha',
};

/** Formato aceito para códigos de serviço/plano. */
export const REGEX_CODIGO = /^[A-Z0-9_]{2,30}$/;

/** "Pigmentação da barba" → "PIGMENTACAO_DA_BARBA" */
export function gerarCodigo(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 30)
    .replace(/_+$/g, '');
}

/** "Pigmentação" → "pigmentacao" (id dos registros de serviço). */
export function gerarSlug(nome: string): string {
  return gerarCodigo(nome).toLowerCase().replace(/_/g, '-');
}

/** Serviços individuais do catálogo (1 código cada), na ordem do catálogo. */
export function servicosIndividuais(catalogo: readonly ServicoAvulso[]): ServicoAvulso[] {
  return catalogo.filter((s) => s.componentes.length === 1);
}

/** Nome amigável de um código de serviço. */
export function nomeServico(codigo: ServicoBase, catalogo?: readonly ServicoAvulso[]): string {
  const doCatalogo = catalogo?.find((s) => s.componentes.length === 1 && s.componentes[0] === codigo)?.nome;
  if (doCatalogo) return doCatalogo;
  if (NOMES_SERVICOS[codigo]) return NOMES_SERVICOS[codigo];
  const t = codigo.toLowerCase().replace(/_/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Texto curto dos serviços: ["CABELO","BARBA"] → "Cabelo + Barba" */
export function descreverServicos(servicos: readonly ServicoBase[], catalogo?: readonly ServicoAvulso[]): string {
  return servicos.map((s) => nomeServico(s, catalogo)).join(' + ');
}
