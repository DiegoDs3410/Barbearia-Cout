/**
 * Valores iniciais reais da Barbearia Cout — usados pelo seed (prisma/seed.ts)
 * e como fallback quando o banco ainda não tem configuração.
 * Nada de dados fictícios aqui.
 */
import {
  ANTECEDENCIA_MINIMA_PADRAO_MIN,
  BARBEARIA,
  DURACAO_SLOT_PADRAO_MIN,
  RESERVA_PAGAMENTO_PADRAO_MIN,
  TURNOS_PADRAO,
} from '@/lib/config';
import type { Configuracoes, GradeDia, GradeSemanal, ServicoAvulso } from '@/types/models';

const DIA_UTIL: GradeDia = {
  aberto: true,
  abertura: '08:00',
  fechamento: '21:00',
  intervaloInicio: '12:00',
  intervaloFim: '13:00',
};
const FECHADO: GradeDia = { aberto: false, abertura: '08:00', fechamento: '12:00' };

export const GRADE_PADRAO: GradeSemanal = [
  FECHADO, // domingo
  DIA_UTIL, // segunda
  DIA_UTIL, // terça
  DIA_UTIL, // quarta
  DIA_UTIL, // quinta
  DIA_UTIL, // sexta
  { aberto: true, abertura: '08:00', fechamento: '18:00', intervaloInicio: '12:00', intervaloFim: '13:00' }, // sábado
];

export function configuracoesPadrao(): Configuracoes {
  return {
    pixChave: BARBEARIA.pixChavePadrao,
    whatsappOficial: BARBEARIA.whatsapp,
    grade: structuredClone(GRADE_PADRAO),
    duracaoSlotMin: DURACAO_SLOT_PADRAO_MIN,
    antecedenciaMinimaMin: ANTECEDENCIA_MINIMA_PADRAO_MIN,
    reservaPagamentoMin: RESERVA_PAGAMENTO_PADRAO_MIN,
    turnos: TURNOS_PADRAO.map((t) => ({ ...t })),
  };
}

/** Serviços avulsos iniciais (preços editáveis no /admin). */
export const SERVICOS_PADRAO: readonly ServicoAvulso[] = [
  { id: 'cabelo', nome: 'Cabelo', componentes: ['CABELO'], precoCentavos: 3500, duracaoMin: 45, ativo: true },
  { id: 'barba', nome: 'Barba', componentes: ['BARBA'], precoCentavos: 3000, duracaoMin: 45, ativo: true },
  { id: 'sobrancelha', nome: 'Sobrancelha', componentes: ['SOBRANCELHA'], precoCentavos: 1500, duracaoMin: 15, ativo: true },
  { id: 'cabelo-barba', nome: 'Cabelo + Barba', componentes: ['CABELO', 'BARBA'], precoCentavos: 6000, duracaoMin: 90, ativo: true },
  { id: 'completo', nome: 'Completo', componentes: ['CABELO', 'BARBA', 'SOBRANCELHA'], precoCentavos: 7000, duracaoMin: 90, ativo: true },
];
