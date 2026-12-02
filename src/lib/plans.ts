import type { Plano, PlanoId, ServicoBase } from '@/types/models';

/** Fonte única dos planos mensais (CLAUDE.md §4.3). Preços em centavos. */
export const PLANOS: readonly Plano[] = [
  { id: 'BRONZE', nome: 'Bronze', precoCentavos: 9000, servicos: ['CABELO'], creditosPorCiclo: 4, cor: '#CD7F32' },
  { id: 'PRATA', nome: 'Prata', precoCentavos: 10000, servicos: ['CABELO', 'SOBRANCELHA'], creditosPorCiclo: 4, cor: '#C0C0C0' },
  { id: 'OURO', nome: 'Ouro', precoCentavos: 13000, servicos: ['CABELO', 'BARBA', 'SOBRANCELHA'], creditosPorCiclo: 4, cor: '#D4AF37' },
  { id: 'DIAMANTE', nome: 'Diamante', precoCentavos: 20000, servicos: ['CABELO', 'BARBA', 'SOBRANCELHA'], creditosPorCiclo: 8, cor: '#E0F2FE' },
];

export function getPlano(id: PlanoId): Plano {
  const plano = PLANOS.find((p) => p.id === id);
  if (!plano) throw new Error(`Plano desconhecido: ${id}`);
  return plano;
}

export const NOMES_SERVICOS: Record<ServicoBase, string> = {
  CABELO: 'Cabelo',
  BARBA: 'Barba',
  SOBRANCELHA: 'Sobrancelha',
};

/** Texto curto dos serviços: ["CABELO","BARBA"] → "Cabelo + Barba" */
export function descreverServicos(servicos: ServicoBase[]): string {
  return servicos.map((s) => NOMES_SERVICOS[s]).join(' + ');
}
