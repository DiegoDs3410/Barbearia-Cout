/**
 * Modelos de domínio da Barbearia Cout.
 * Datas de calendário: "YYYY-MM-DD" (dia no fuso America/Sao_Paulo).
 * Horários: "HH:mm". Instantes (criadoEm, inicio, fim): ISO 8601 em UTC.
 * Valores monetários: SEMPRE em centavos (inteiros).
 */
import type { Turno, TurnoId } from '@/lib/config';

/**
 * Código de um serviço base ("CABELO", "BARBA", "SOBRANCELHA" ou um criado no
 * /admin, ex. "PIGMENTACAO"). Maiúsculas, dígitos e _ (2–30 caracteres).
 */
export type ServicoBase = string;

/** Item do catálogo avulso (pode ser um combo de serviços base). */
export interface ServicoAvulso {
  id: string;
  nome: string;
  descricao?: string;
  /** 1 código = serviço individual; vários = combo de individuais. */
  componentes: ServicoBase[];
  precoCentavos: number;
  /** Duração estimada em minutos (o agendamento reserva slots suficientes). */
  duracaoMin: number;
  ativo: boolean;
}

/** Código do plano ("BRONZE", "OURO"… ou um criado no /admin). */
export type PlanoId = string;

export interface Plano {
  id: PlanoId;
  nome: string;
  descricao?: string;
  precoCentavos: number;
  servicos: ServicoBase[];
  creditosPorCiclo: number;
  cor: string;
  /** Inativo: some do site e não aceita novas assinaturas (as existentes seguem). */
  ativo: boolean;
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
  /** Código "PLANO-XXXXXX" que o barbeiro passa ao cliente; gerado ao ativar. */
  codigo?: string;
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

/**
 * PENDENTE_PAGAMENTO → (AGENDADO | CANCELADO | EXPIRADO)
 * AGENDADO → (CONCLUIDO | CANCELADO | FALTOU)
 */
/** Como o cliente vai pagar um avulso. Dinheiro: paga na barbearia, o barbeiro confirma o horário. */
export type FormaPagamento = 'PIX' | 'DINHEIRO';

/** Cliente VIP cadastrado pelo barbeiro: entra no site com o próprio código. */
export interface ClienteVip {
  id: string;
  nome: string;
  /** Apenas dígitos, com DDI 55. */
  whatsapp: string;
  /** Código de acesso (ex.: "VIP-7K3QX2"), único. */
  codigo: string;
  ativo: boolean;
  observacao?: string;
  criadoEm: string;
}

export type StatusAgendamento =
  | 'PENDENTE_PAGAMENTO'
  | 'EXPIRADO'
  | 'AGENDADO'
  | 'CONCLUIDO'
  | 'CANCELADO'
  | 'FALTOU';

export interface Agendamento {
  id: string;
  data: string;
  hora: string;
  /** Congelada na criação para não quebrar se a duração do slot mudar. */
  duracaoMin: number;
  nome: string;
  whatsapp: string;
  servicos: ServicoBase[];
  /** Valor do atendimento (0 quando 100% coberto pelo plano). */
  valorCentavos: number;
  /** Preenchido quando o atendimento usa crédito de plano. */
  assinaturaId?: string;
  status: StatusAgendamento;
  /** true depois que o crédito foi descontado (ao concluir). */
  creditoConsumido: boolean;
  /** Enquanto PENDENTE_PAGAMENTO: até quando o horário fica reservado (ISO). */
  expiraEm?: string;
  /** Quando o barbeiro confirmou o Pix (ISO). */
  pagamentoConfirmadoEm?: string;
  /** Ausente = Pix (agendamentos antigos). */
  formaPagamento?: FormaPagamento;
  criadoEm: string;
}

/** Horário aberto apenas numa data (fora da grade padrão). */
export interface HorarioExtra {
  id: string;
  data: string;
  hora: string;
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
  /** Nome exibido no site. Vazio → BARBEARIA.nome. */
  nomeBarbearia?: string;
  pixChave: string;
  /** WhatsApp oficial (apenas dígitos, com DDI). Vazio → BARBEARIA.whatsapp. */
  whatsappOficial?: string;
  grade: GradeSemanal;
  duracaoSlotMin: number;
  antecedenciaMinimaMin: number;
  /** Minutos que um avulso segura o horário aguardando o Pix. */
  reservaPagamentoMin: number;
  turnos: Turno[];
}

/* ------------------------------------------------------------------ */
/* DTOs trocados entre Server Actions e componentes                    */
/* ------------------------------------------------------------------ */

/** Resultado de uma Server Action (erros viram mensagem, nunca exceção no cliente). */
export type Resultado<T> = { ok: true; dados: T } | { ok: false; erro: string };
