/**
 * Modelos de domínio da Barbearia Cout.
 * Datas de calendário: "YYYY-MM-DD" (dia no fuso America/Sao_Paulo).
 * Horários: "HH:mm". Instantes (criadoEm, inicio, fim): ISO 8601 em UTC.
 * Valores monetários: SEMPRE em centavos (inteiros).
 */
import type { Turno, TurnoId } from '@/lib/config';

export type ServicoBase = 'CABELO' | 'BARBA' | 'SOBRANCELHA';

/** Item do catálogo avulso (pode ser um combo de serviços base). */
export interface ServicoAvulso {
  id: string;
  nome: string;
  componentes: ServicoBase[];
  precoCentavos: number;
  /** Duração estimada em minutos (o agendamento reserva slots suficientes). */
  duracaoMin: number;
  ativo: boolean;
}

export type PlanoId = 'BRONZE' | 'PRATA' | 'OURO' | 'DIAMANTE';

export interface Plano {
  id: PlanoId;
  nome: string;
  precoCentavos: number;
  servicos: ServicoBase[];
  creditosPorCiclo: number;
  cor: string;
}

export type StatusAssinatura = 'PENDENTE' | 'ATIVA' | 'RECUSADA' | 'EXPIRADA' | 'CANCELADA';

export interface Assinatura {
  id: string;
  nome: string;
  /** Normalizado: apenas dígitos, com DDI 55. */
  whatsapp: string;
  planoId: PlanoId;
  /** Valor cobrado no Pix, congelado no momento da contratação. */
  valorCentavos: number;
  status: StatusAssinatura;
  criadoEm: string;
  /** Data/hora da aprovação (início do ciclo). */
  inicio?: string;
  /** inicio + 30 dias. */
  fim?: string;
  creditosRestantes: number;
}

export interface ClienteFixo {
  id: string;
  nome: string;
  whatsapp?: string;
  assinaturaId?: string;
  /** 0 = domingo … 6 = sábado */
  diaSemana: number;
  hora: string;
  /** Serviço habitual (informativo). */
  servicos?: ServicoBase[];
  ativo: boolean;
  criadoEm: string;
}

/** Reabre o slot do cliente fixo apenas nesta data. */
export interface FixoExcecao {
  id: string;
  clienteFixoId: string;
  data: string;
}

export type TipoBloqueio = 'DIA' | 'TURNO' | 'HORARIO';

export interface Bloqueio {
  id: string;
  data: string;
  tipo: TipoBloqueio;
  /** Obrigatório quando tipo = 'TURNO'. */
  turno?: TurnoId;
  /** Obrigatório quando tipo = 'HORARIO' (um ou mais slots "HH:mm"). */
  horarios?: string[];
  motivo?: string;
  criadoEm: string;
}

export type StatusAgendamento = 'AGENDADO' | 'CONCLUIDO' | 'CANCELADO' | 'FALTOU';

export interface Agendamento {
  id: string;
  data: string;
  hora: string;
  /** Congelada na criação para não quebrar se a duração do slot mudar. */
  duracaoMin: number;
  nome: string;
  whatsapp: string;
  servicos: ServicoBase[];
  /** Valor a pagar no local (0 quando 100% coberto pelo plano). */
  valorCentavos: number;
  /** Preenchido quando o atendimento usa crédito de plano. */
  assinaturaId?: string;
  status: StatusAgendamento;
  /** true depois que o crédito foi descontado (ao concluir). */
  creditoConsumido: boolean;
  criadoEm: string;
}

export interface GradeDia {
  aberto: boolean;
  abertura: string;
  fechamento: string;
  intervaloInicio?: string;
  intervaloFim?: string;
}

/** Índice 0 = domingo … 6 = sábado. */
export type GradeSemanal = [GradeDia, GradeDia, GradeDia, GradeDia, GradeDia, GradeDia, GradeDia];

export interface Configuracoes {
  pixChave: string;
  /** WhatsApp oficial (apenas dígitos, com DDI). Vazio → BARBEARIA.whatsapp. */
  whatsappOficial?: string;
  grade: GradeSemanal;
  duracaoSlotMin: number;
  antecedenciaMinimaMin: number;
  turnos: Turno[];
}

/* ------------------------------------------------------------------ */
/* DTOs trocados entre Server Actions e componentes                    */
/* ------------------------------------------------------------------ */

/** Resultado de uma Server Action (erros viram mensagem, nunca exceção no cliente). */
export type Resultado<T> = { ok: true; dados: T } | { ok: false; erro: string };
