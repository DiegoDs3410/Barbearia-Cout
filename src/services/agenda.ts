/**
 * Fluxos de negócio — SOMENTE SERVIDOR (chamados pelas Server Actions em
 * src/app/actions/*): agendar (avulso só confirma após o Pix), confirmar/recusar
 * pagamento, editar/excluir, concluir (desconta crédito), contratar plano
 * (gera Pix), bloquear com checagem de conflitos.
 *
 * Preço, crédito, limite semanal e disponibilidade são SEMPRE recalculados aqui.
 */
import 'server-only';
import { BARBEARIA, LIMITE_USOS_PLANO_SEMANA } from '@/lib/config';
import {
  dataNaBarbearia,
  diaDaSemana,
  formatarDataExtenso,
  hojeNaBarbearia,
  horaParaMinutos,
  minutosParaHora,
  semanaDe,
  somarDias,
} from '@/lib/datetime';
import { formatarBRL } from '@/lib/money';
import { formatarWhatsapp, normalizarWhatsapp, whatsappValido } from '@/lib/phone';
import { descreverServicos } from '@/lib/plans';
import { linkWhatsappBarbearia } from '@/lib/whatsapp';
import type {
  Agendamento,
  Assinatura,
  Bloqueio,
  ClienteFixo,
  PlanoId,
  ServicoBase,
  FormaPagamento,
  StatusAgendamento,
} from '@/types/models';
import { gerarPayloadPix } from '@/utils/pix';
import { calcularPreco, duracaoServicos, type ResultadoPreco } from '@/utils/pricing';
import {
  agendamentoOcupaHorario,
  calcularSlots,
  type DadosAgenda,
  gerarHorariosDaGrade,
  iniciosParaDuracao,
  type Slot,
  slotDisponivel,
  slotsNecessarios,
} from '@/utils/schedule';
import { notificarPagamentoConfirmado } from '@/services/notificacao';
import * as db from '@/services/storage';
import { getRepositorio, type NovoAgendamento, type Periodo } from '@/services/repositorio';

export { descreverServicos } from '@/lib/plans';
export { proximaOcorrenciaFixo } from '@/lib/datetime';

const MIN_MS = 60_000;

/* ------------------------------ Dados da agenda ------------------------------ */

/** Lê do banco tudo que o motor de horários precisa para o período. */
export async function carregarDadosAgenda(periodo: Periodo, agora?: Date): Promise<DadosAgenda> {
  const agoraReal = new Date();
  await db.expirarPagamentosPendentes(agoraReal);
  const [config, bloqueios, clientesFixos, excecoes, agendamentos, extras] = await Promise.all([
    db.getConfiguracoes(),
    db.listarBloqueios(periodo),
    db.listarClientesFixos(),
    db.listarExcecoesFixos(periodo),
    db.listarAgendamentos({ periodo, status: ['AGENDADO', 'CONCLUIDO', 'PENDENTE_PAGAMENTO'] }),
    db.listarHorariosExtras(periodo),
  ]);
  return { config, bloqueios, clientesFixos, excecoes, agendamentos, extras, agora, agoraReal };
}

const dia = (data: string): Periodo => ({ de: data, ate: data });

/**
 * Todos os horários do dia ("YYYY-MM-DD") com o status de cada um.
 * Para a agenda pública, filtre por `disponivel` e NÃO exiba ids/nomes.
 */
export async function getAvailableSlots(data: string, agora?: Date): Promise<Slot[]> {
  return calcularSlots(data, await carregarDadosAgenda(dia(data), agora));
}

/* ------------------------------ Assinante ------------------------------ */

/** Dados do assinante que podem ir para o navegador (sem ids internos). */
export interface InfoAssinante {
  nome: string;
  planoId: PlanoId;
  planoNome: string;
  cor: string;
  creditosRestantes: number;
  creditosPorCiclo: number;
  /** Serviços cobertos pelo plano. */
  servicosPlano: ServicoBase[];
  /** "YYYY-MM-DD" */
  venceEm: string;
  /** Máximo de atendimentos com o plano por semana (seg–dom). */
  limiteSemanal: number;
}

/**
 * No site público, o plano só vale para quem entrou com o código do plano.
 * Assinaturas antigas, sem código, continuam reconhecidas pelo WhatsApp.
 * Sem `acesso` (painel do barbeiro e testes): sem essa restrição.
 */
export interface AcessoPlano {
  /** Assinatura liberada pelo código digitado no login (se houver). */
  assinaturaIdDoLogin?: string;
}

async function assinaturaDoCliente(whatsapp: string, acesso?: AcessoPlano): Promise<Assinatura | undefined> {
  const a = await db.getAssinaturaAtivaPorWhatsapp(whatsapp);
  if (!a || !acesso || !a.codigo) return a;
  return a.id === acesso.assinaturaIdDoLogin ? a : undefined;
}

/** Reconhecimento de assinante pelo WhatsApp (badge, créditos e vencimento). */
export async function consultarAssinante(whatsapp: string, acesso?: AcessoPlano): Promise<InfoAssinante | null> {
  if (!whatsappValido(whatsapp)) return null;
  const a = await assinaturaDoCliente(whatsapp, acesso);
  if (!a || !a.fim) return null;
  const plano = await db.getPlanoEfetivo(a.planoId);
  return {
    nome: a.nome,
    planoId: plano.id,
    planoNome: plano.nome,
    cor: plano.cor,
    creditosRestantes: a.creditosRestantes,
    creditosPorCiclo: plano.creditosPorCiclo,
    servicosPlano: plano.servicos,
    venceEm: dataNaBarbearia(a.fim),
    limiteSemanal: LIMITE_USOS_PLANO_SEMANA,
  };
}

/** Quantos agendamentos da lista contam como uso do plano (cancelado/falta/expirado não contam). */
export function contarUsosDoPlano(lista: Agendamento[], agoraReal: Date = new Date()): number {
  return lista.filter((a) => !!a.assinaturaId && agendamentoOcupaHorario(a, agoraReal)).length;
}

/** Atendimentos com crédito da assinatura na semana (seg–dom) da data. */
async function usosNaSemana(assinaturaId: string, data: string, ignorarId?: string): Promise<number> {
  const lista = await db.listarAgendamentos({ periodo: semanaDe(data) });
  return contarUsosDoPlano(lista.filter((a) => a.assinaturaId === assinaturaId && a.id !== ignorarId));
}

/**
 * Preço para o cliente (com reconhecimento de assinante). Com `data`, aplica a
 * trava de 1 atendimento com plano por semana.
 */
export async function cotarAgendamento(
  whatsapp: string,
  servicos: ServicoBase[],
  data?: string,
  ignorarId?: string,
  acesso?: AcessoPlano,
): Promise<ResultadoPreco> {
  const [assinatura, catalogo] = await Promise.all([
    assinaturaDoCliente(whatsapp, acesso),
    db.listarServicos(),
  ]);
  return calcularPreco({
    servicos,
    catalogo,
    assinatura,
    plano: assinatura ? await db.getPlanoEfetivo(assinatura.planoId) : undefined,
    usosPlanoNaSemana: assinatura && data ? await usosNaSemana(assinatura.id, data, ignorarId) : 0,
  });
}

/* ------------------------------ Agendamento ------------------------------ */

/** Quantos slots consecutivos os serviços escolhidos ocupam. */
export async function slotsDoAtendimento(servicos: ServicoBase[]): Promise<number> {
  const [config, catalogo] = await Promise.all([db.getConfiguracoes(), db.listarServicos()]);
  return slotsNecessarios(duracaoServicos(servicos, catalogo), config.duracaoSlotMin);
}

/** Minutos reservados na agenda para os serviços (múltiplo da duração do slot). */
export async function duracaoReservada(servicos: ServicoBase[]): Promise<number> {
  const [config, qtd] = await Promise.all([db.getConfiguracoes(), slotsDoAtendimento(servicos)]);
  return qtd * config.duracaoSlotMin;
}

/**
 * Horários que o cliente pode escolher na data (agenda pública):
 * apenas inícios com slots livres suficientes. Não expõe nomes/ids.
 */
export async function horariosLivres(data: string, servicos: ServicoBase[]): Promise<string[]> {
  const [slots, duracao] = await Promise.all([getAvailableSlots(data), duracaoReservada(servicos)]);
  return iniciosParaDuracao(slots, duracao).map((s) => s.hora);
}

export interface DiaDisponivel {
  data: string;
  fechado: boolean;
  horarios: string[];
}

/** Horários livres dos próximos `dias` dias (uma ida ao banco para o período todo). */
export async function disponibilidadePublica(
  servicos: ServicoBase[],
  dias: number,
  agora: Date = new Date(),
): Promise<DiaDisponivel[]> {
  await db.validarServicosAtivos(servicos);
  const hoje = hojeNaBarbearia(agora);
  const periodo = { de: hoje, ate: somarDias(hoje, dias - 1) };
  const [dados, duracao] = await Promise.all([carregarDadosAgenda(periodo, agora), duracaoReservada(servicos)]);
  return Array.from({ length: dias }, (_, i) => {
    const data = somarDias(hoje, i);
    const slots = calcularSlots(data, dados);
    return { data, fechado: slots.length === 0, horarios: iniciosParaDuracao(slots, duracao).map((s) => s.hora) };
  });
}

export interface DadosAgendamento {
  data: string;
  hora: string;
  nome: string;
  whatsapp: string;
  servicos: ServicoBase[];
  /** Só vale para avulso com valor > 0. Padrão: Pix. */
  formaPagamento?: FormaPagamento;
  /** Agendamento pelo site: o plano só vale com o código (ver AcessoPlano). */
  acessoPlano?: AcessoPlano;
}

/** Pix do agendamento avulso aguardando pagamento. */
export interface PagamentoPix {
  valorCentavos: number;
  pixPayload: string;
  linkComprovante: string;
  /** ISO — até quando o horário fica reservado. */
  expiraEm: string;
}

export interface ReservaAgendamento {
  agendamento: Agendamento;
  /** Presente quando há valor a pagar (status PENDENTE_PAGAMENTO). */
  pagamento: PagamentoPix | null;
}

/**
 * Agendamento público. Valor > 0 → PENDENTE_PAGAMENTO:
 *  - Pix: o horário fica reservado por `reservaPagamentoMin` e só é confirmado
 *    quando o barbeiro confirmar o Pix;
 *  - Dinheiro: o horário fica reservado (sem prazo) até o barbeiro confirmar ou
 *    recusar no /admin; o cliente paga na barbearia.
 * Valor 0 (100% coberto pelo plano) → AGENDADO direto.
 */
export async function agendar(dados: DadosAgendamento, agora: Date = new Date()): Promise<ReservaAgendamento> {
  const config = await db.getConfiguracoes();
  const agendamento = await gravarAgendamento(dados, { agora, reservaMin: config.reservaPagamentoMin });
  if (agendamento.status !== 'PENDENTE_PAGAMENTO' || agendamento.formaPagamento === 'DINHEIRO') {
    return { agendamento, pagamento: null };
  }
  return { agendamento, pagamento: await gerarPagamentoAgendamento(agendamento) };
}

/**
 * "+ Novo Encaixe" (admin): mesmas regras do agendamento público, mas ignora a
 * antecedência mínima/horário passado e já entra confirmado (o barbeiro combina
 * o pagamento). Continua recusando slots ocupados, bloqueados ou de fixo.
 */
export async function encaixar(dados: DadosAgendamento): Promise<Agendamento> {
  return gravarAgendamento(dados, { agora: INICIO_DOS_TEMPOS });
}

/** Horários onde cabe um encaixe (ignora antecedência mínima). */
export async function horariosParaEncaixe(data: string, servicos: ServicoBase[], ignorarId?: string): Promise<string[]> {
  const [dados, duracao] = await Promise.all([carregarDadosAgenda(dia(data), INICIO_DOS_TEMPOS), duracaoReservada(servicos)]);
  const semProprio = { ...dados, agendamentos: dados.agendamentos.filter((a) => a.id !== ignorarId) };
  return iniciosParaDuracao(calcularSlots(data, semProprio), duracao).map((s) => s.hora);
}

/** Referência de "agora" no passado distante: nenhum slot conta como passado. */
const INICIO_DOS_TEMPOS = new Date(0);

const erroLimiteSemanal = () =>
  new Error(
    `Seu plano permite ${LIMITE_USOS_PLANO_SEMANA} atendimento por semana e já existe um marcado nesta semana. ` +
      'Escolha outra semana ou atualize a página para agendar como avulso.',
  );

async function validarDadosCliente(dados: DadosAgendamento): Promise<{ nome: string; servicos: ServicoBase[] }> {
  const nome = dados.nome.trim();
  if (nome.length < 2) throw new Error('Informe seu nome');
  if (!whatsappValido(dados.whatsapp)) throw new Error('WhatsApp inválido');
  const servicos = [...new Set(dados.servicos)];
  if (servicos.length === 0) throw new Error('Escolha ao menos um serviço');
  await db.validarServicosAtivos(servicos);
  return { nome, servicos };
}

async function gravarAgendamento(
  dados: DadosAgendamento,
  opcoes: { agora: Date; reservaMin?: number },
): Promise<Agendamento> {
  const { nome, servicos } = await validarDadosCliente(dados);

  const [agenda, duracao, preco] = await Promise.all([
    carregarDadosAgenda(dia(dados.data), opcoes.agora),
    duracaoReservada(servicos),
    cotarAgendamento(dados.whatsapp, servicos, dados.data, undefined, dados.acessoPlano),
  ]);

  const indisponivel = () => new Error('Este horário não está mais disponível. Escolha outro.');
  if (!slotDisponivel(dados.data, dados.hora, agenda, duracao)) throw indisponivel();

  const aguardaConfirmacao = opcoes.reservaMin !== undefined && preco.valorCentavos > 0;
  const emDinheiro = aguardaConfirmacao && dados.formaPagamento === 'DINHEIRO';
  const aguardaPix = aguardaConfirmacao && !emDinheiro;
  const novo: NovoAgendamento = {
    data: dados.data,
    hora: dados.hora,
    duracaoMin: duracao,
    nome,
    whatsapp: normalizarWhatsapp(dados.whatsapp),
    servicos,
    valorCentavos: preco.valorCentavos,
    assinaturaId: preco.assinaturaId,
    status: aguardaConfirmacao ? 'PENDENTE_PAGAMENTO' : 'AGENDADO',
    creditoConsumido: false,
    formaPagamento: emDinheiro ? 'DINHEIRO' : 'PIX',
    ...(aguardaPix ? { expiraEm: new Date(Date.now() + opcoes.reservaMin! * MIN_MS).toISOString() } : {}),
  };

  // Revalida dentro da trava da data (e da assinatura), com tudo relido: evita
  // dupla reserva e 2 usos do plano na mesma semana em pedidos simultâneos.
  return db.inserirAgendamento(
    novo,
    (ctx) => {
      if (!slotDisponivel(dados.data, dados.hora, { ...agenda, agendamentos: ctx.agendamentosDaData }, duracao)) {
        throw indisponivel();
      }
      if (preco.assinaturaId && contarUsosDoPlano(ctx.usosDoPlanoNaSemana) >= LIMITE_USOS_PLANO_SEMANA) {
        throw erroLimiteSemanal();
      }
    },
    preco.assinaturaId ? { assinaturaId: preco.assinaturaId, semana: semanaDe(dados.data) } : undefined,
  );
}

/** Pix Copia e Cola + link do comprovante de um agendamento aguardando pagamento. */
export async function gerarPagamentoAgendamento(ag: Agendamento): Promise<PagamentoPix> {
  const [chave, recebedor, nomeBarbearia, whatsappOficial, catalogo] = await Promise.all([
    db.getChavePix(),
    db.getNomeRecebedorPix(),
    db.getNomeBarbearia(),
    db.getWhatsappOficial(),
    db.listarServicos(),
  ]);
  const pixPayload = gerarPayloadPix({
    chave,
    nome: recebedor,
    cidade: BARBEARIA.pixCidade,
    valorCentavos: ag.valorCentavos,
    txid: ag.id.replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || undefined,
  });
  const mensagem =
    `Olá! Segue o comprovante do Pix do meu agendamento na ${nomeBarbearia}.\n` +
    `Nome: ${ag.nome}\n` +
    `Data: ${formatarDataExtenso(ag.data)}\n` +
    `Horário: ${ag.hora}\n` +
    `Serviços: ${descreverServicos(ag.servicos, catalogo)}\n` +
    `Valor: ${formatarBRL(ag.valorCentavos)}\n` +
    `WhatsApp: ${formatarWhatsapp(ag.whatsapp)}`;
  return {
    valorCentavos: ag.valorCentavos,
    pixPayload,
    linkComprovante: linkWhatsappBarbearia(mensagem, whatsappOficial),
    expiraEm: ag.expiraEm ?? new Date().toISOString(),
  };
}

/** Outro agendamento que ocupa a agenda se sobrepõe a este intervalo? */
function conflitaComOutros(hora: string, duracaoMin: number, outros: Agendamento[], agoraReal: Date): Agendamento | undefined {
  const ini = horaParaMinutos(hora);
  const fim = ini + duracaoMin;
  return outros.find((o) => {
    if (!agendamentoOcupaHorario(o, agoraReal)) return false;
    const oIni = horaParaMinutos(o.hora);
    return ini < oIni + o.duracaoMin && oIni < fim;
  });
}

/**
 * "Confirmar Pagamento" no /admin: PENDENTE_PAGAMENTO (ou EXPIRADO, se o
 * horário ainda estiver livre) → AGENDADO. Dispara a notificação.
 */
export async function confirmarPagamentoAgendamento(id: string): Promise<Agendamento> {
  const ag = await db.getAgendamento(id);
  if (!ag) throw new Error('Agendamento não encontrado');
  const agoraReal = new Date();
  const repo = await getRepositorio();
  const confirmado = await repo.atualizarAgendamentoComTrava(
    id,
    ag.data,
    (atual, ctx) => {
      if (atual.status !== 'PENDENTE_PAGAMENTO' && atual.status !== 'EXPIRADO') {
        throw new Error('Este agendamento não está aguardando pagamento');
      }
      if (conflitaComOutros(atual.hora, atual.duracaoMin, ctx.agendamentosDaData, agoraReal)) {
        throw new Error('A reserva expirou e o horário já foi ocupado. Combine outro horário e use "Editar".');
      }
      if (atual.assinaturaId && contarUsosDoPlano(ctx.usosDoPlanoNaSemana, agoraReal) >= LIMITE_USOS_PLANO_SEMANA) {
        throw new Error('O plano deste cliente já tem um atendimento nesta semana. Edite o agendamento como avulso.');
      }
      return {
        parcial: { status: 'AGENDADO', pagamentoConfirmadoEm: agoraReal.toISOString(), expiraEm: undefined },
      };
    },
    ag.assinaturaId ? { assinaturaId: ag.assinaturaId, semana: semanaDe(ag.data) } : undefined,
  );
  const [whatsappOficial, nomeBarbearia, catalogo] = await Promise.all([
    db.getWhatsappOficial(),
    db.getNomeBarbearia(),
    db.listarServicos(),
  ]);
  await notificarPagamentoConfirmado(
    { tipo: 'PAGAMENTO_AGENDAMENTO_CONFIRMADO', agendamento: confirmado, catalogo },
    { whatsappOficial, nomeBarbearia },
  );
  return confirmado;
}

/** "Recusar" no /admin: o Pix não veio → CANCELADO (libera o horário). */
export async function recusarPagamentoAgendamento(id: string): Promise<Agendamento> {
  const ag = await db.getAgendamento(id);
  if (!ag) throw new Error('Agendamento não encontrado');
  return (await getRepositorio()).atualizarAgendamentoComTrava(id, ag.data, (atual) => {
    if (atual.status !== 'PENDENTE_PAGAMENTO' && atual.status !== 'EXPIRADO') {
      throw new Error('Este agendamento não está aguardando pagamento');
    }
    return { parcial: { status: 'CANCELADO', expiraEm: undefined } };
  });
}

/**
 * Concluir no /admin: é AQUI que o crédito é descontado (transação atômica).
 * Se a assinatura ficou sem crédito/expirou entre o agendamento e a conclusão,
 * o atendimento é recalculado como avulso.
 */
export async function concluirAgendamento(id: string): Promise<Agendamento> {
  const ag = await db.getAgendamento(id);
  if (!ag) throw new Error('Agendamento não encontrado');
  if (ag.status !== 'AGENDADO') throw new Error('Só é possível concluir agendamentos confirmados');
  const repo = await getRepositorio();
  const jaMudou = () => new Error('Só é possível concluir agendamentos confirmados');

  if (ag.assinaturaId && !ag.creditoConsumido) {
    const r = await repo.concluirComCredito(id, ag.assinaturaId, new Date());
    if (r === 'concluido') return (await db.getAgendamento(id))!;
    if (r === 'status_mudou') throw jaMudou();
    // Sem crédito: cobra avulso.
    const avulso = calcularPreco({ servicos: ag.servicos, catalogo: await db.listarServicos() });
    const atualizado = await repo.atualizarAgendamentoSeStatus(id, 'AGENDADO', {
      status: 'CONCLUIDO',
      assinaturaId: undefined,
      valorCentavos: avulso.valorCentavos,
    });
    if (!atualizado) throw jaMudou();
    return atualizado;
  }
  const atualizado = await repo.atualizarAgendamentoSeStatus(id, 'AGENDADO', { status: 'CONCLUIDO' });
  if (!atualizado) throw jaMudou();
  return atualizado;
}

/** Cancelar: não consome crédito. Vale para confirmados e para os que aguardam Pix. */
export async function cancelarAgendamento(id: string): Promise<Agendamento> {
  const repo = await getRepositorio();
  const r =
    (await repo.atualizarAgendamentoSeStatus(id, 'AGENDADO', { status: 'CANCELADO' })) ??
    (await repo.atualizarAgendamentoSeStatus(id, 'PENDENTE_PAGAMENTO', { status: 'CANCELADO', expiraEm: undefined }));
  if (!r) throw new Error('Só é possível cancelar agendamentos em aberto');
  return r;
}

/** Faltou: não consome crédito. */
export async function marcarFalta(id: string): Promise<Agendamento> {
  const r = await (await getRepositorio()).atualizarAgendamentoSeStatus(id, 'AGENDADO', { status: 'FALTOU' });
  if (!r) throw new Error('Só é possível marcar falta em agendamentos em aberto');
  return r;
}

/* ------------------------------ Edição pelo admin ------------------------------ */

export interface EdicaoAgendamento {
  data: string;
  hora: string;
  nome: string;
  whatsapp: string;
  servicos: ServicoBase[];
  status: StatusAgendamento;
  /** Valor manual (centavos). Ausente = recalcula quando serviços/data/cliente mudam. */
  valorCentavos?: number;
}

/**
 * Edita qualquer dado de um agendamento. Revalida o horário (sem antecedência
 * mínima, como o encaixe) quando data/hora/serviços mudam ou quando ele volta
 * a ocupar a agenda. Sair de CONCLUIDO devolve o crédito; ir para CONCLUIDO
 * passa por concluirAgendamento() (desconta o crédito).
 */
export async function editarAgendamento(id: string, edicao: EdicaoAgendamento): Promise<Agendamento> {
  const atual = await db.getAgendamento(id);
  if (!atual) throw new Error('Agendamento não encontrado');
  const nome = edicao.nome.trim();
  if (nome.length < 2) throw new Error('Informe o nome');
  if (!whatsappValido(edicao.whatsapp)) throw new Error('WhatsApp inválido');
  const whatsapp = normalizarWhatsapp(edicao.whatsapp);
  const servicos = [...new Set(edicao.servicos)];
  if (servicos.length === 0) throw new Error('Escolha ao menos um serviço');
  const catalogo = await db.listarServicos();
  const conhecidos = new Set(catalogo.filter((s) => s.componentes.length === 1).map((s) => s.componentes[0]));
  if (!servicos.every((s) => conhecidos.has(s))) throw new Error('Serviço desconhecido');

  const mesmoConjunto = servicos.length === atual.servicos.length && servicos.every((s) => atual.servicos.includes(s));
  const mudouHorario = edicao.data !== atual.data || edicao.hora !== atual.hora || !mesmoConjunto;
  const mudouCobranca = !mesmoConjunto || edicao.data !== atual.data || whatsapp !== atual.whatsapp;
  const alvoConcluido = edicao.status === 'CONCLUIDO';
  const jaConcluido = atual.status === 'CONCLUIDO';
  // Para concluir, grava como AGENDADO e conclui em seguida (desconta o crédito).
  const statusGravado: StatusAgendamento = alvoConcluido && !jaConcluido ? 'AGENDADO' : edicao.status;
  const vaiOcupar = ['AGENDADO', 'CONCLUIDO', 'PENDENTE_PAGAMENTO'].includes(statusGravado);
  const agoraReal = new Date();
  const passaAOcupar = vaiOcupar && !agendamentoOcupaHorario(atual, agoraReal);

  const duracao = mesmoConjunto ? atual.duracaoMin : await duracaoReservada(servicos);
  const config = await db.getConfiguracoes();

  let valorCentavos = atual.valorCentavos;
  let assinaturaId = atual.assinaturaId;
  if (!jaConcluido && mudouCobranca) {
    const preco = await cotarAgendamento(whatsapp, servicos, edicao.data, id);
    valorCentavos = preco.valorCentavos;
    assinaturaId = preco.assinaturaId;
  }
  if (edicao.valorCentavos !== undefined) {
    if (!Number.isInteger(edicao.valorCentavos) || edicao.valorCentavos < 0) throw new Error('Valor inválido');
    valorCentavos = edicao.valorCentavos;
  }
  const agenda = vaiOcupar && (mudouHorario || passaAOcupar) ? await carregarDadosAgenda(dia(edicao.data), INICIO_DOS_TEMPOS) : null;

  const repo = await getRepositorio();
  const editado = await repo.atualizarAgendamentoComTrava(
    id,
    edicao.data,
    (lido, ctx) => {
      if (agenda) {
        const semProprio = { ...agenda, agendamentos: ctx.agendamentosDaData };
        if (!slotDisponivel(edicao.data, edicao.hora, semProprio, duracao)) {
          throw new Error('Esse horário não está livre (ocupado, bloqueado ou de cliente fixo).');
        }
      }
      if (
        assinaturaId &&
        !jaConcluido &&
        vaiOcupar &&
        contarUsosDoPlano(ctx.usosDoPlanoNaSemana, agoraReal) >= LIMITE_USOS_PLANO_SEMANA
      ) {
        throw erroLimiteSemanal();
      }
      const saiDeConcluido = lido.status === 'CONCLUIDO' && statusGravado !== 'CONCLUIDO';
      return {
        devolverCredito: saiDeConcluido && lido.creditoConsumido,
        parcial: {
          data: edicao.data,
          hora: edicao.hora,
          duracaoMin: duracao,
          nome,
          whatsapp,
          servicos,
          valorCentavos,
          assinaturaId,
          status: statusGravado,
          ...(saiDeConcluido ? { creditoConsumido: false } : {}),
          expiraEm:
            statusGravado === 'PENDENTE_PAGAMENTO' && lido.formaPagamento !== 'DINHEIRO'
              ? (lido.expiraEm ?? new Date(agoraReal.getTime() + config.reservaPagamentoMin * MIN_MS).toISOString())
              : undefined,
        },
      };
    },
    assinaturaId ? { assinaturaId, semana: semanaDe(edicao.data) } : undefined,
  );
  if (alvoConcluido && !jaConcluido) return concluirAgendamento(id);
  return editado;
}

/** Exclui de vez (devolve o crédito se já tinha sido consumido). */
export async function excluirAgendamento(id: string): Promise<Agendamento> {
  return (await getRepositorio()).removerAgendamento(id);
}

/* ------------------------------ Planos / Pix ------------------------------ */

export interface ContratacaoPlano {
  assinatura: Assinatura;
  /** Pix Copia e Cola (também é o conteúdo do QR Code). */
  pixPayload: string;
  /** Link wa.me para enviar o comprovante. */
  linkComprovante: string;
}

export async function gerarPixDoPlano(planoId: PlanoId, txid?: string): Promise<string> {
  const [plano, chave, recebedor] = await Promise.all([
    db.getPlanoEfetivo(planoId),
    db.getChavePix(),
    db.getNomeRecebedorPix(),
  ]);
  return gerarPayloadPix({
    chave,
    nome: recebedor,
    cidade: BARBEARIA.pixCidade,
    valorCentavos: plano.precoCentavos,
    txid,
  });
}

export async function contratarPlano(dados: { nome: string; whatsapp: string; planoId: PlanoId }): Promise<ContratacaoPlano> {
  if (dados.nome.trim().length < 2) throw new Error('Informe seu nome');
  if (!whatsappValido(dados.whatsapp)) throw new Error('WhatsApp inválido');

  const assinatura = await db.criarAssinatura(dados);
  const [plano, whatsappOficial, nomeBarbearia, pixPayload] = await Promise.all([
    db.getPlanoEfetivo(assinatura.planoId),
    db.getWhatsappOficial(),
    db.getNomeBarbearia(),
    gerarPixDoPlano(assinatura.planoId),
  ]);
  const mensagem =
    `Olá! Quero assinar um plano na ${nomeBarbearia}. Segue o comprovante do Pix.\n` +
    `Nome: ${assinatura.nome}\n` +
    `Plano: ${plano.nome}\n` +
    `Valor: ${formatarBRL(assinatura.valorCentavos)}\n` +
    `WhatsApp: ${formatarWhatsapp(assinatura.whatsapp)}`;

  return {
    assinatura,
    pixPayload,
    linkComprovante: linkWhatsappBarbearia(mensagem, whatsappOficial),
  };
}

/**
 * "Confirmar Pagamento" do plano: PENDENTE → ATIVA (libera os créditos por
 * 30 dias). Dispara a notificação.
 */
export async function confirmarPagamentoPlano(id: string, agora: Date = new Date()): Promise<Assinatura> {
  const assinatura = await db.aprovarAssinatura(id, agora);
  const [plano, whatsappOficial, nomeBarbearia] = await Promise.all([
    db.getPlanoEfetivo(assinatura.planoId),
    db.getWhatsappOficial(),
    db.getNomeBarbearia(),
  ]);
  await notificarPagamentoConfirmado(
    { tipo: 'PAGAMENTO_PLANO_CONFIRMADO', assinatura, plano },
    { whatsappOficial, nomeBarbearia },
  );
  return assinatura;
}

/* ------------------------------ Bloqueios ------------------------------ */

export interface ConflitosBloqueio {
  agendamentos: Agendamento[];
  clientesFixos: ClienteFixo[];
}

/** Agendamentos em aberto (confirmados ou aguardando Pix) e fixos afetados por um bloqueio. */
export async function verificarConflitosBloqueio(
  bloqueio: Omit<Bloqueio, 'id' | 'criadoEm'>,
): Promise<ConflitosBloqueio> {
  const dados = await carregarDadosAgenda(dia(bloqueio.data));
  const { config } = dados;
  const dur = config.duracaoSlotMin;

  const cobre = (hora: string, duracao: number): boolean => {
    const ini = horaParaMinutos(hora);
    const fim = ini + duracao;
    switch (bloqueio.tipo) {
      case 'DIA':
        return true;
      case 'TURNO': {
        const t = config.turnos.find((x) => x.id === bloqueio.turno);
        return !!t && ini >= horaParaMinutos(t.inicio) && ini < horaParaMinutos(t.fim);
      }
      case 'HORARIO':
        return (bloqueio.horarios ?? []).some((h) => {
          const hIni = horaParaMinutos(h);
          return ini < hIni + dur && hIni < fim;
        });
    }
  };

  const agendamentos = dados.agendamentos.filter(
    (a) =>
      a.data === bloqueio.data &&
      (a.status === 'AGENDADO' || a.status === 'PENDENTE_PAGAMENTO') &&
      cobre(a.hora, a.duracaoMin || dur),
  );

  const dow = diaDaSemana(bloqueio.data);
  const liberados = new Set(dados.excecoes.filter((e) => e.data === bloqueio.data).map((e) => e.clienteFixoId));
  const clientesFixos = dados.clientesFixos.filter(
    (f) => f.ativo && f.diaSemana === dow && !liberados.has(f.id) && cobre(f.hora, dur),
  );

  return { agendamentos, clientesFixos };
}

export type ResultadoBloqueio = { ok: true; bloqueio: Bloqueio } | { ok: false; conflitos: ConflitosBloqueio };

/**
 * Cria o bloqueio. Se houver conflitos e `confirmado` não for true,
 * NÃO grava e devolve a lista de afetados para o alerta.
 * Nunca cancela agendamentos automaticamente.
 */
export async function criarBloqueio(
  dados: Omit<Bloqueio, 'id' | 'criadoEm'>,
  confirmado = false,
): Promise<ResultadoBloqueio> {
  const conflitos = await verificarConflitosBloqueio(dados);
  const temConflito = conflitos.agendamentos.length > 0 || conflitos.clientesFixos.length > 0;
  if (temConflito && !confirmado) return { ok: false, conflitos };
  return { ok: true, bloqueio: await db.salvarBloqueio(dados) };
}

/**
 * Horários do dia (para o seletor de "horário avulso" no admin e o cadastro de
 * fixos). `incluirExtras`: também os horários extras abertos naquela data.
 */
export async function horariosDaGrade(data: string, incluirExtras = true): Promise<string[]> {
  const [config, extras] = await Promise.all([
    db.getConfiguracoes(),
    incluirExtras ? db.listarHorariosExtras(data) : Promise.resolve([]),
  ]);
  return gerarHorariosDaGrade(data, config, extras).map(({ ini }) => minutosParaHora(ini));
}

/* ------------------------------ Admin: linha do tempo ------------------------------ */

export type StatusLinhaTempo =
  | 'LIVRE'
  | 'AVULSO'
  | 'ASSINANTE'
  | 'AGUARDANDO_PIX'
  | 'CONTINUACAO'
  | 'FIXO'
  | 'BLOQUEADO';

export interface ItemLinhaTempo {
  hora: string;
  fim: string;
  status: StatusLinhaTempo;
  /** Horário extra aberto só nesta data. */
  extra?: boolean;
  agendamento?: Agendamento;
  clienteFixo?: ClienteFixo;
  bloqueio?: Bloqueio;
}

/**
 * Linha do tempo completa do dia para o /admin (inclui horários já passados).
 * Agendamentos que ocupam vários slots aparecem no 1º e os seguintes viram 'CONTINUACAO'.
 */
export async function linhaDoTempoAdmin(data: string): Promise<ItemLinhaTempo[]> {
  const dados = await carregarDadosAgenda(dia(data), INICIO_DOS_TEMPOS);
  const porId = new Map(dados.agendamentos.map((a) => [a.id, a]));
  const fixos = new Map(dados.clientesFixos.map((f) => [f.id, f]));
  const bloqueios = new Map(dados.bloqueios.map((b) => [b.id, b]));
  const vistos = new Set<string>();

  return calcularSlots(data, dados).map((slot: Slot): ItemLinhaTempo => {
    const base = { hora: slot.hora, fim: slot.fim, ...(slot.extra ? { extra: true } : {}) };
    if (slot.status === 'ocupado' && slot.agendamentoId) {
      const ag = porId.get(slot.agendamentoId);
      if (vistos.has(slot.agendamentoId)) return { ...base, status: 'CONTINUACAO', agendamento: ag };
      vistos.add(slot.agendamentoId);
      const status: StatusLinhaTempo =
        ag?.status === 'PENDENTE_PAGAMENTO' ? 'AGUARDANDO_PIX' : ag?.assinaturaId ? 'ASSINANTE' : 'AVULSO';
      return { ...base, status, agendamento: ag };
    }
    if (slot.status === 'bloqueado') {
      return { ...base, status: 'BLOQUEADO', bloqueio: slot.bloqueioId ? bloqueios.get(slot.bloqueioId) : undefined };
    }
    if (slot.status === 'cliente_fixo' && slot.clienteFixoId) {
      return { ...base, status: 'FIXO', clienteFixo: fixos.get(slot.clienteFixoId) };
    }
    return { ...base, status: 'LIVRE' };
  });
}
