/**
 * Porta de persistência — CRUD "burro", sem regra de negócio.
 *
 * - Produção: PostgreSQL via Prisma (src/services/repositorio-prisma.ts).
 * - Testes: implementação em memória (src/services/repositorio-memoria.ts),
 *   injetada com setRepositorio().
 *
 * As regras (preço, crédito, disponibilidade, validações) ficam em
 * src/services/storage.ts, src/services/agenda.ts e src/utils/* — assim
 * nada depende do ORM.
 *
 * SOMENTE SERVIDOR.
 */
import type {
  Agendamento,
  Assinatura,
  Bloqueio,
  ClienteFixo,
  ClienteVip,
  Configuracoes,
  FixoExcecao,
  HorarioExtra,
  Plano,
  PlanoId,
  ServicoAvulso,
  StatusAgendamento,
  StatusAssinatura,
} from '@/types/models';

/** Intervalo de datas de calendário "YYYY-MM-DD" (inclusivo). */
export interface Periodo {
  de: string;
  ate: string;
}

export interface FiltroAgendamentos {
  data?: string;
  periodo?: Periodo;
  whatsapp?: string;
  status?: StatusAgendamento[];
}

export interface FiltroAssinaturas {
  whatsapp?: string;
  status?: StatusAssinatura[];
}

export type NovoAgendamento = Omit<Agendamento, 'id' | 'criadoEm'>;
export type NovaAssinatura = Omit<Assinatura, 'id' | 'criadoEm'>;
export type NovoClienteFixo = Omit<ClienteFixo, 'id' | 'criadoEm'>;
export type NovoClienteVip = Omit<ClienteVip, 'id' | 'criadoEm'>;
export type NovoBloqueio = Omit<Bloqueio, 'id' | 'criadoEm'>;

/** O que a validação recebe, relido DENTRO da trava (transação). */
export interface ContextoTrava {
  /** Agendamentos (qualquer status) da data alvo — sem o próprio, numa edição. */
  agendamentosDaData: Agendamento[];
  /** Agendamentos (qualquer status) da assinatura na semana pedida — sem o próprio. */
  usosDoPlanoNaSemana: Agendamento[];
}

export interface OpcoesTrava {
  /** Também trava a assinatura e carrega os agendamentos dela nesta semana. */
  assinaturaId?: string;
  semana?: Periodo;
}

/** Resultado de `montar` numa edição sob trava. */
export interface AlteracaoAgendamento {
  parcial: Partial<NovoAgendamento>;
  /** Devolve +1 crédito à assinatura do agendamento (na mesma transação). */
  devolverCredito?: boolean;
}

export interface Repositorio {
  /* Configurações (registro único) */
  lerConfiguracoes(): Promise<Configuracoes | null>;
  gravarConfiguracoes(config: Configuracoes): Promise<void>;

  /* Serviços avulsos */
  listarServicos(): Promise<ServicoAvulso[]>;
  salvarServico(servico: ServicoAvulso): Promise<ServicoAvulso>;
  removerServico(id: string): Promise<void>;

  /* Planos */
  listarPlanos(): Promise<Plano[]>;
  atualizarPrecoPlano(id: PlanoId, precoCentavos: number): Promise<void>;
  /** Cria ou atualiza pelo código (`id`). Novos entram no fim da lista. */
  salvarPlano(plano: Plano): Promise<Plano>;

  /* Assinaturas */
  listarAssinaturas(filtro?: FiltroAssinaturas): Promise<Assinatura[]>;
  getAssinatura(id: string): Promise<Assinatura | null>;
  getAssinaturaPorCodigo(codigo: string): Promise<Assinatura | null>;
  inserirAssinatura(dados: NovaAssinatura): Promise<Assinatura>;
  atualizarAssinatura(id: string, parcial: Partial<NovaAssinatura>): Promise<Assinatura>;
  removerAssinatura(id: string): Promise<void>;
  /** ATIVA com validade ≤ agora → EXPIRADA e créditos zerados. */
  expirarVencidas(agora: Date): Promise<void>;

  /* Clientes fixos e liberações pontuais */
  listarClientesFixos(): Promise<ClienteFixo[]>;
  getClienteFixo(id: string): Promise<ClienteFixo | null>;
  inserirClienteFixo(dados: NovoClienteFixo): Promise<ClienteFixo>;
  atualizarClienteFixo(id: string, dados: NovoClienteFixo): Promise<ClienteFixo>;
  /** Remove o fixo e suas liberações. */
  removerClienteFixo(id: string): Promise<void>;
  listarExcecoesFixos(periodo?: Periodo): Promise<FixoExcecao[]>;
  /** Idempotente: devolve a existente se já houver liberação para o fixo na data. */
  inserirExcecaoFixo(clienteFixoId: string, data: string): Promise<FixoExcecao>;
  removerExcecaoFixo(id: string): Promise<void>;

  /* Clientes VIP */
  listarClientesVip(): Promise<ClienteVip[]>;
  getClienteVip(id: string): Promise<ClienteVip | null>;
  /** Busca exata pelo código (já normalizado em maiúsculas). */
  getClienteVipPorCodigo(codigo: string): Promise<ClienteVip | null>;
  /** Lança se o código já existir. */
  inserirClienteVip(dados: NovoClienteVip): Promise<ClienteVip>;
  atualizarClienteVip(id: string, parcial: Partial<NovoClienteVip>): Promise<ClienteVip>;
  removerClienteVip(id: string): Promise<void>;

  /* Bloqueios */
  listarBloqueios(periodo?: Periodo): Promise<Bloqueio[]>;
  inserirBloqueio(dados: NovoBloqueio): Promise<Bloqueio>;
  removerBloqueio(id: string): Promise<void>;

  /* Horários extras */
  listarHorariosExtras(periodo?: Periodo): Promise<HorarioExtra[]>;
  /** Idempotente: devolve o existente se a data/hora já estiver aberta. */
  inserirHorarioExtra(data: string, hora: string): Promise<HorarioExtra>;
  removerHorarioExtra(id: string): Promise<void>;

  /* Agendamentos */
  listarAgendamentos(filtro?: FiltroAgendamentos): Promise<Agendamento[]>;
  getAgendamento(id: string): Promise<Agendamento | null>;
  /**
   * Insere sob trava exclusiva da data (evita dupla reserva em concorrência):
   * relê os agendamentos da data, chama `validar` (que deve lançar se o
   * horário não estiver mais livre) e só então grava.
   */
  inserirAgendamentoComTrava(
    dados: NovoAgendamento,
    validar: (ctx: ContextoTrava) => void,
    opcoes?: OpcoesTrava,
  ): Promise<Agendamento>;
  /**
   * Edição sob trava da data `dataAlvo` (e da assinatura, se pedida): relê o
   * agendamento e o contexto, chama `montar` (que lança se não puder) e grava
   * tudo numa transação, inclusive a devolução de crédito.
   */
  atualizarAgendamentoComTrava(
    id: string,
    dataAlvo: string,
    montar: (atual: Agendamento, ctx: ContextoTrava) => AlteracaoAgendamento,
    opcoes?: OpcoesTrava,
  ): Promise<Agendamento>;
  /** Exclui; se o crédito já tinha sido consumido, devolve-o (transação). */
  removerAgendamento(id: string): Promise<Agendamento>;
  /** PENDENTE_PAGAMENTO com `expiraEm` ≤ agora → EXPIRADO. */
  expirarPagamentosPendentes(agora: Date): Promise<void>;
  /**
   * Atualiza só se o status atual for `statusEsperado` (evita conclusão/cancelamento
   * duplicado em concorrência). Devolve null se o status já mudou.
   */
  atualizarAgendamentoSeStatus(
    id: string,
    statusEsperado: StatusAgendamento,
    parcial: Partial<NovoAgendamento>,
  ): Promise<Agendamento | null>;
  /**
   * Transação: conclui o agendamento (AGENDADO → CONCLUIDO, creditoConsumido = true)
   * E desconta 1 crédito da assinatura, apenas se ela estiver ATIVA, na validade
   * e com crédito > 0 (nunca fica negativo).
   * - 'concluido'     → ambos gravados;
   * - 'sem_credito'   → nada gravado (assinatura sem crédito/inválida);
   * - 'status_mudou'  → nada gravado (agendamento não está mais AGENDADO).
   */
  concluirComCredito(
    agendamentoId: string,
    assinaturaId: string,
    agora: Date,
  ): Promise<'concluido' | 'sem_credito' | 'status_mudou'>;
}

let atual: Repositorio | null = null;

/** Repositório ativo (Prisma por padrão; carregado sob demanda para os testes não precisarem do banco). */
export async function getRepositorio(): Promise<Repositorio> {
  if (!atual) {
    const { criarRepositorioPrisma } = await import('./repositorio-prisma');
    atual = criarRepositorioPrisma();
  }
  return atual;
}

/** Injeta outro repositório (testes). */
export function setRepositorio(repo: Repositorio): void {
  atual = repo;
}
