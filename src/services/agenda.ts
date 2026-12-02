/**
 * Fluxos de negócio — SOMENTE SERVIDOR (chamados pelas Server Actions em
 * src/app/actions/*): agendar, concluir (desconta crédito), contratar plano
 * (gera Pix), bloquear com checagem de conflitos.
 *
 * Preço, crédito e disponibilidade são SEMPRE recalculados aqui.
 */
import 'server-only';
import { BARBEARIA } from '@/lib/config';
import {
  dataNaBarbearia,
  diaDaSemana,
  hojeNaBarbearia,
  horaParaMinutos,
  minutosParaHora,
  somarDias,
} from '@/lib/datetime';
import { formatarBRL } from '@/lib/money';
import { formatarWhatsapp, normalizarWhatsapp, whatsappValido } from '@/lib/phone';
import { linkWhatsappBarbearia } from '@/lib/whatsapp';
import type {
  Agendamento,
  Assinatura,
  Bloqueio,
  ClienteFixo,
  PlanoId,
  ServicoBase,
} from '@/types/models';
import { gerarPayloadPix } from '@/utils/pix';
import { calcularPreco, duracaoServicos, type ResultadoPreco } from '@/utils/pricing';
import {
  calcularSlots,
  type DadosAgenda,
  gerarHorariosDaGrade,
  iniciosDisponiveis,
  type Slot,
  slotDisponivel,
  slotsNecessarios,
} from '@/utils/schedule';
import * as db from '@/services/storage';
import { getRepositorio, type Periodo } from '@/services/repositorio';

export { descreverServicos } from '@/lib/plans';
export { proximaOcorrenciaFixo } from '@/lib/datetime';

/* ------------------------------ Dados da agenda ------------------------------ */

/** Lê do banco tudo que o motor de horários precisa para o período. */
export async function carregarDadosAgenda(periodo: Periodo, agora?: Date): Promise<DadosAgenda> {
  const [config, bloqueios, clientesFixos, excecoes, agendamentos] = await Promise.all([
    db.getConfiguracoes(),
    db.listarBloqueios(periodo),
    db.listarClientesFixos(),
    db.listarExcecoesFixos(periodo),
    db.listarAgendamentos({ periodo, status: ['AGENDADO', 'CONCLUIDO'] }),
  ]);
  return { config, bloqueios, clientesFixos, excecoes, agendamentos, agora };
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
}

/** Reconhecimento de assinante pelo WhatsApp (badge, créditos e vencimento). */
export async function consultarAssinante(whatsapp: string): Promise<InfoAssinante | null> {
  if (!whatsappValido(whatsapp)) return null;
  const a = await db.getAssinaturaAtivaPorWhatsapp(whatsapp);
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
  };
}

/** Preço para o cliente (com reconhecimento de assinante). */
export async function cotarAgendamento(whatsapp: string, servicos: ServicoBase[]): Promise<ResultadoPreco> {
  const [assinatura, catalogo] = await Promise.all([
    db.getAssinaturaAtivaPorWhatsapp(whatsapp),
    db.listarServicos(),
  ]);
  return calcularPreco({
    servicos,
    catalogo,
    assinatura,
    plano: assinatura ? await db.getPlanoEfetivo(assinatura.planoId) : undefined,
  });
}

/* ------------------------------ Agendamento ------------------------------ */

/** Quantos slots consecutivos os serviços escolhidos ocupam. */
export async function slotsDoAtendimento(servicos: ServicoBase[]): Promise<number> {
  const [config, catalogo] = await Promise.all([db.getConfiguracoes(), db.listarServicos()]);
  return slotsNecessarios(duracaoServicos(servicos, catalogo), config.duracaoSlotMin);
}

/**
 * Horários que o cliente pode escolher na data (agenda pública):
 * apenas inícios com slots livres suficientes. Não expõe nomes/ids.
 */
export async function horariosLivres(data: string, servicos: ServicoBase[]): Promise<string[]> {
  const [slots, qtd] = await Promise.all([getAvailableSlots(data), slotsDoAtendimento(servicos)]);
  return iniciosDisponiveis(slots, qtd).map((s) => s.hora);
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
  const hoje = hojeNaBarbearia(agora);
  const periodo = { de: hoje, ate: somarDias(hoje, dias - 1) };
  const [dados, qtd] = await Promise.all([carregarDadosAgenda(periodo, agora), slotsDoAtendimento(servicos)]);
  return Array.from({ length: dias }, (_, i) => {
    const data = somarDias(hoje, i);
    const fechado = !dados.config.grade[diaDaSemana(data)]?.aberto;
    const horarios = fechado ? [] : iniciosDisponiveis(calcularSlots(data, dados), qtd).map((s) => s.hora);
    return { data, fechado, horarios };
  });
}

export interface DadosAgendamento {
  data: string;
  hora: string;
  nome: string;
  whatsapp: string;
  servicos: ServicoBase[];
}

export async function agendar(dados: DadosAgendamento): Promise<Agendamento> {
  return gravarAgendamento(dados);
}

/**
 * "+ Novo Encaixe" (admin): mesmas regras do agendamento público, mas ignora a
 * antecedência mínima/horário passado — o barbeiro pode lançar um cliente que
 * acabou de chegar. Continua recusando slots ocupados, bloqueados ou de fixo.
 */
export async function encaixar(dados: DadosAgendamento): Promise<Agendamento> {
  return gravarAgendamento(dados, INICIO_DOS_TEMPOS);
}

/** Horários onde cabe um encaixe (ignora antecedência mínima). */
export async function horariosParaEncaixe(data: string, servicos: ServicoBase[]): Promise<string[]> {
  const [dados, qtd] = await Promise.all([carregarDadosAgenda(dia(data), INICIO_DOS_TEMPOS), slotsDoAtendimento(servicos)]);
  return iniciosDisponiveis(calcularSlots(data, dados), qtd).map((s) => s.hora);
}

/** Referência de "agora" no passado distante: nenhum slot conta como passado. */
const INICIO_DOS_TEMPOS = new Date(0);

async function gravarAgendamento(dados: DadosAgendamento, agora?: Date): Promise<Agendamento> {
  const nome = dados.nome.trim();
  if (nome.length < 2) throw new Error('Informe seu nome');
  if (!whatsappValido(dados.whatsapp)) throw new Error('WhatsApp inválido');
  const servicos = [...new Set(dados.servicos)];
  if (servicos.length === 0) throw new Error('Escolha ao menos um serviço');

  const [agenda, qtdSlots, preco] = await Promise.all([
    carregarDadosAgenda(dia(dados.data), agora),
    slotsDoAtendimento(servicos),
    cotarAgendamento(dados.whatsapp, servicos),
  ]);

  const indisponivel = () => new Error('Este horário não está mais disponível. Escolha outro.');
  if (!slotDisponivel(dados.data, dados.hora, agenda, qtdSlots)) throw indisponivel();

  // Revalida dentro da trava da data, com os agendamentos relidos (evita dupla reserva).
  return db.inserirAgendamento(
    {
      data: dados.data,
      hora: dados.hora,
      duracaoMin: qtdSlots * agenda.config.duracaoSlotMin,
      nome,
      whatsapp: normalizarWhatsapp(dados.whatsapp),
      servicos,
      valorCentavos: preco.valorCentavos,
      assinaturaId: preco.assinaturaId,
      status: 'AGENDADO',
      creditoConsumido: false,
    },
    (agendamentosDaData) => {
      if (!slotDisponivel(dados.data, dados.hora, { ...agenda, agendamentos: agendamentosDaData }, qtdSlots)) {
        throw indisponivel();
      }
    },
  );
}

/**
 * Concluir no /admin: é AQUI que o crédito é descontado (transação atômica).
 * Se a assinatura ficou sem crédito/expirou entre o agendamento e a conclusão,
 * o atendimento é recalculado como avulso.
 */
export async function concluirAgendamento(id: string): Promise<Agendamento> {
  const ag = await db.getAgendamento(id);
  if (!ag) throw new Error('Agendamento não encontrado');
  if (ag.status !== 'AGENDADO') throw new Error('Só é possível concluir agendamentos em aberto');
  const repo = await getRepositorio();
  const jaMudou = () => new Error('Só é possível concluir agendamentos em aberto');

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

/** Cancelar: não consome crédito. */
export async function cancelarAgendamento(id: string): Promise<Agendamento> {
  const r = await (await getRepositorio()).atualizarAgendamentoSeStatus(id, 'AGENDADO', { status: 'CANCELADO' });
  if (!r) throw new Error('Só é possível cancelar agendamentos em aberto');
  return r;
}

/** Faltou: não consome crédito. */
export async function marcarFalta(id: string): Promise<Agendamento> {
  const r = await (await getRepositorio()).atualizarAgendamentoSeStatus(id, 'AGENDADO', { status: 'FALTOU' });
  if (!r) throw new Error('Só é possível marcar falta em agendamentos em aberto');
  return r;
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
  const [plano, chave] = await Promise.all([db.getPlanoEfetivo(planoId), db.getChavePix()]);
  return gerarPayloadPix({
    chave,
    nome: BARBEARIA.pixNomeRecebedor,
    cidade: BARBEARIA.pixCidade,
    valorCentavos: plano.precoCentavos,
    txid,
  });
}

export async function contratarPlano(dados: { nome: string; whatsapp: string; planoId: PlanoId }): Promise<ContratacaoPlano> {
  if (dados.nome.trim().length < 2) throw new Error('Informe seu nome');
  if (!whatsappValido(dados.whatsapp)) throw new Error('WhatsApp inválido');

  const assinatura = await db.criarAssinatura(dados);
  const [plano, whatsappOficial, pixPayload] = await Promise.all([
    db.getPlanoEfetivo(assinatura.planoId),
    db.getWhatsappOficial(),
    gerarPixDoPlano(assinatura.planoId),
  ]);
  const mensagem =
    `Olá! Segue o comprovante do Pix do meu plano na ${BARBEARIA.nome}.\n` +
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

/* ------------------------------ Bloqueios ------------------------------ */

export interface ConflitosBloqueio {
  agendamentos: Agendamento[];
  clientesFixos: ClienteFixo[];
}

/** Agendamentos AGENDADO e fixos (sem exceção) afetados por um bloqueio. */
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
    (a) => a.data === bloqueio.data && a.status === 'AGENDADO' && cobre(a.hora, a.duracaoMin || dur),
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

/** Horários da grade do dia (para montar o seletor de "horário avulso" no admin). */
export async function horariosDaGrade(data: string): Promise<string[]> {
  const config = await db.getConfiguracoes();
  return gerarHorariosDaGrade(data, config).map(({ ini }) => minutosParaHora(ini));
}

/* ------------------------------ Admin: linha do tempo ------------------------------ */

export type StatusLinhaTempo = 'LIVRE' | 'AVULSO' | 'ASSINANTE' | 'CONTINUACAO' | 'FIXO' | 'BLOQUEADO';

export interface ItemLinhaTempo {
  hora: string;
  fim: string;
  status: StatusLinhaTempo;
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
    const base = { hora: slot.hora, fim: slot.fim };
    if (slot.status === 'ocupado' && slot.agendamentoId) {
      const ag = porId.get(slot.agendamentoId);
      if (vistos.has(slot.agendamentoId)) return { ...base, status: 'CONTINUACAO', agendamento: ag };
      vistos.add(slot.agendamentoId);
      return { ...base, status: ag?.assinaturaId ? 'ASSINANTE' : 'AVULSO', agendamento: ag };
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
