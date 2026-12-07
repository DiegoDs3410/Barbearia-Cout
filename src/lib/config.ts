/**
 * Dados fixos da Barbearia Cout — fonte única (ver CLAUDE.md §2).
 * Nunca espalhe WhatsApp, chave Pix, cidade etc. pelos componentes.
 */

export const BARBEARIA = {
  nome: 'Barbearia Cout',
  slogan: 'Seu estilo sempre em dia!',
  /**
   * Número oficial (8 dígitos após o DDD). Se o link wa.me não abrir a
   * conversa certa, troque aqui por '5533999101252' (com o 9º dígito).
   */
  whatsapp: '553399101252',
  /** Fallback: a chave efetiva vem das configurações salvas no /admin. */
  pixChavePadrao: '11146542640',
  /** Máx. 25 caracteres, sem acentos. */
  pixNomeRecebedor: 'BARBEARIA COUT',
  /** Máx. 15 caracteres, maiúsculas, sem acentos. */
  pixCidade: 'CARATINGA',
  logo: '/images/logo-cout.jpg',
  timezone: 'America/Sao_Paulo',
} as const;

export type TurnoId = 'MANHA' | 'TARDE' | 'NOITE';

export interface Turno {
  id: TurnoId;
  nome: string;
  /** "HH:mm" (inclusivo) */
  inicio: string;
  /** "HH:mm" (exclusivo) */
  fim: string;
}

/** Turnos padrão — editáveis no /admin (Configurações). */
export const TURNOS_PADRAO: readonly Turno[] = [
  { id: 'MANHA', nome: 'Manhã', inicio: '08:00', fim: '12:00' },
  { id: 'TARDE', nome: 'Tarde', inicio: '13:00', fim: '18:00' },
  { id: 'NOITE', nome: 'Noite', inicio: '18:00', fim: '21:00' },
];

/** Duração padrão de cada slot, em minutos. */
export const DURACAO_SLOT_PADRAO_MIN = 45;

/** Antecedência mínima para agendar (minutos a partir de agora). */
export const ANTECEDENCIA_MINIMA_PADRAO_MIN = 60;

/** Ciclo dos planos mensais, em dias. */
export const CICLO_PLANO_DIAS = 30;

/**
 * Máximo de atendimentos com crédito de plano por semana (segunda a domingo,
 * fuso da barbearia). Vale para todos os planos.
 */
export const LIMITE_USOS_PLANO_SEMANA = 1;

/** Minutos que um agendamento avulso segura o horário aguardando o Pix (padrão). */
export const RESERVA_PAGAMENTO_PADRAO_MIN = 30;

/** Senha padrão do /admin quando ADMIN_PASSWORD não está definida. */
export const ADMIN_PASSWORD_PADRAO = '1234';

/**
 * Senha do admin. Use APENAS no servidor (Server Actions / Route Handlers):
 * variáveis sem prefixo NEXT_PUBLIC_ não existem no navegador.
 */
export function getAdminPassword(): string {
  return process.env.ADMIN_PASSWORD || ADMIN_PASSWORD_PADRAO;
}
