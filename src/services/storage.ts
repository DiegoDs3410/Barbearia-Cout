/**
 * Camada de dados com regras de integridade — SOMENTE SERVIDOR.
 *
 * Persistência real: PostgreSQL via Prisma (ver src/services/repositorio*.ts).
 * Aqui ficam as validações e transições de estado (aprovar, renovar,
 * expirar, descontar crédito…). Preço e disponibilidade ficam em src/utils/*
 * e os fluxos completos em src/services/agenda.ts.
 *
 * Nunca importe este arquivo em componentes 'use client': use as Server
 * Actions de src/app/actions/*.
 */
import 'server-only';
import { BARBEARIA, CICLO_PLANO_DIAS, DURACAO_SLOT_PADRAO_MIN } from '@/lib/config';
import { diaDaSemana } from '@/lib/datetime';
import { configuracoesPadrao } from '@/lib/padroes';
import { normalizarWhatsapp } from '@/lib/phone';
import { getPlano, PLANOS } from '@/lib/plans';
import type {
  Agendamento,
  Assinatura,
  Bloqueio,
  ClienteFixo,
  Configuracoes,
  FixoExcecao,
  Plano,
  PlanoId,
  ServicoAvulso,
} from '@/types/models';
import { getRepositorio, type FiltroAgendamentos, type NovoAgendamento, type Periodo } from './repositorio';

export type * from '@/types/models';
export { configuracoesPadrao, GRADE_PADRAO, SERVICOS_PADRAO } from '@/lib/padroes';
export type { Periodo } from './repositorio';

const repo = getRepositorio;
const DIA_MS = 24 * 60 * 60 * 1000;

/* ------------------------------------------------------------------ */
/* Configurações                                                       */
/* ------------------------------------------------------------------ */

export async function getConfiguracoes(): Promise<Configuracoes> {
  const salvo = await (await repo()).lerConfiguracoes();
  return { ...configuracoesPadrao(), ...(salvo ?? {}) };
}

export async function salvarConfiguracoes(parcial: Partial<Configuracoes>): Promise<Configuracoes> {
  const nova = { ...(await getConfiguracoes()), ...parcial };
  if (!nova.pixChave?.trim()) throw new Error('Informe a chave Pix');
  if (!(nova.duracaoSlotMin > 0)) throw new Error('Duração do slot inválida');
  await (await repo()).gravarConfiguracoes(nova);
  return nova;
}

/** Chave Pix efetiva: a salva no admin tem prioridade sobre o padrão. */
export async function getChavePix(): Promise<string> {
  return (await getConfiguracoes()).pixChave || BARBEARIA.pixChavePadrao;
}

/** WhatsApp oficial efetivo (dígitos com DDI): o salvo no admin tem prioridade. */
export async function getWhatsappOficial(): Promise<string> {
  return (await getConfiguracoes()).whatsappOficial?.replace(/\D/g, '') || BARBEARIA.whatsapp;
}

/* ------------------------------------------------------------------ */
/* Serviços avulsos                                                    */
/* ------------------------------------------------------------------ */

export async function listarServicos(): Promise<ServicoAvulso[]> {
  // Registros sem duração assumem a duração de um slot.
  return (await (await repo()).listarServicos()).map((s) => ({
    ...s,
    duracaoMin: s.duracaoMin > 0 ? s.duracaoMin : DURACAO_SLOT_PADRAO_MIN,
  }));
}

export async function getServico(id: string): Promise<ServicoAvulso | undefined> {
  return (await listarServicos()).find((s) => s.id === id);
}

export async function salvarServico(servico: ServicoAvulso): Promise<ServicoAvulso> {
  if (!Number.isInteger(servico.precoCentavos) || servico.precoCentavos < 0) {
    throw new Error('Preço deve ser um inteiro em centavos ≥ 0');
  }
  return (await repo()).salvarServico(servico);
}

export async function atualizarPrecoServico(id: string, precoCentavos: number): Promise<ServicoAvulso> {
  const atual = await getServico(id);
  if (!atual) throw new Error('Serviço não encontrado');
  return salvarServico({ ...atual, precoCentavos });
}

/* ------------------------------------------------------------------ */
/* Planos (tabela Plano; lib/plans.ts é o fallback e a fonte do seed)   */
/* ------------------------------------------------------------------ */

/** Planos com os preços efetivos (editáveis no /admin). */
export async function listarPlanos(): Promise<Plano[]> {
  const doBanco = await (await repo()).listarPlanos();
  return PLANOS.map((p) => doBanco.find((b) => b.id === p.id) ?? { ...p });
}

export async function getPlanoEfetivo(id: PlanoId): Promise<Plano> {
  getPlano(id); // valida o id
  return (await listarPlanos()).find((p) => p.id === id)!;
}

export async function salvarPrecoPlano(id: PlanoId, precoCentavos: number): Promise<void> {
  if (!Number.isInteger(precoCentavos) || precoCentavos <= 0) {
    throw new Error('Preço do plano deve ser um inteiro em centavos > 0');
  }
  getPlano(id);
  await (await repo()).atualizarPrecoPlano(id, precoCentavos);
}

export { getPlano };

/* ------------------------------------------------------------------ */
/* Assinaturas                                                         */
/* ------------------------------------------------------------------ */

/** Marca como EXPIRADA toda assinatura ATIVA cujo fim já passou (créditos não acumulam). */
export async function sincronizarExpiradas(agora: Date = new Date()): Promise<void> {
  await (await repo()).expirarVencidas(agora);
}

export async function listarAssinaturas(): Promise<Assinatura[]> {
  await sincronizarExpiradas();
  // Pendentes no topo, depois mais recentes.
  return (await (await repo()).listarAssinaturas()).sort((a, b) => {
    if (a.status === 'PENDENTE' && b.status !== 'PENDENTE') return -1;
    if (b.status === 'PENDENTE' && a.status !== 'PENDENTE') return 1;
    return b.criadoEm.localeCompare(a.criadoEm);
  });
}

export async function contarAssinaturasPendentes(): Promise<number> {
  return (await (await repo()).listarAssinaturas({ status: ['PENDENTE'] })).length;
}

export async function getAssinatura(id: string): Promise<Assinatura | undefined> {
  await sincronizarExpiradas();
  return (await (await repo()).getAssinatura(id)) ?? undefined;
}

/** Assinatura ATIVA e dentro da validade para o WhatsApp (créditos podem ser 0). */
export async function getAssinaturaAtivaPorWhatsapp(
  whatsapp: string,
  agora: Date = new Date(),
): Promise<Assinatura | undefined> {
  await sincronizarExpiradas(agora);
  const lista = await (await repo()).listarAssinaturas({ whatsapp: normalizarWhatsapp(whatsapp), status: ['ATIVA'] });
  return lista.find((a) => !!a.fim && new Date(a.fim) > agora);
}

/** Cria a assinatura como PENDENTE (aguardando comprovante Pix). */
export async function criarAssinatura(dados: { nome: string; whatsapp: string; planoId: PlanoId }): Promise<Assinatura> {
  const plano = await getPlanoEfetivo(dados.planoId);
  return (await repo()).inserirAssinatura({
    nome: dados.nome.trim(),
    whatsapp: normalizarWhatsapp(dados.whatsapp),
    planoId: plano.id,
    valorCentavos: plano.precoCentavos,
    status: 'PENDENTE',
    creditosRestantes: 0,
  });
}

async function exigirAssinatura(id: string): Promise<Assinatura> {
  const a = await getAssinatura(id);
  if (!a) throw new Error('Assinatura não encontrada');
  return a;
}

/** Aprovação pelo barbeiro: inicia o ciclo de 30 dias e libera os créditos. */
export async function aprovarAssinatura(id: string, agora: Date = new Date()): Promise<Assinatura> {
  const a = await exigirAssinatura(id);
  if (a.status !== 'PENDENTE') throw new Error('Só é possível aprovar assinaturas pendentes');
  const plano = await getPlanoEfetivo(a.planoId);
  return (await repo()).atualizarAssinatura(id, {
    status: 'ATIVA',
    inicio: agora.toISOString(),
    fim: new Date(agora.getTime() + CICLO_PLANO_DIAS * DIA_MS).toISOString(),
    creditosRestantes: plano.creditosPorCiclo,
  });
}

/**
 * "Renovar +30 dias": inicia um NOVO ciclo a partir de agora, com os créditos
 * do plano (créditos não acumulam). Vale para ATIVA, EXPIRADA ou CANCELADA.
 */
export async function renovarAssinatura(id: string, agora: Date = new Date()): Promise<Assinatura> {
  const a = await exigirAssinatura(id);
  if (a.status === 'PENDENTE' || a.status === 'RECUSADA') {
    throw new Error('Aprove o pagamento antes de renovar');
  }
  const plano = await getPlanoEfetivo(a.planoId);
  return (await repo()).atualizarAssinatura(id, {
    status: 'ATIVA',
    valorCentavos: plano.precoCentavos,
    inicio: agora.toISOString(),
    fim: new Date(agora.getTime() + CICLO_PLANO_DIAS * DIA_MS).toISOString(),
    creditosRestantes: plano.creditosPorCiclo,
  });
}

export async function recusarAssinatura(id: string): Promise<Assinatura> {
  const a = await exigirAssinatura(id);
  if (a.status !== 'PENDENTE') throw new Error('Só é possível recusar assinaturas pendentes');
  return (await repo()).atualizarAssinatura(id, { status: 'RECUSADA' });
}

export async function cancelarAssinatura(id: string): Promise<Assinatura> {
  await exigirAssinatura(id);
  return (await repo()).atualizarAssinatura(id, { status: 'CANCELADA', creditosRestantes: 0 });
}

/* ------------------------------------------------------------------ */
/* Clientes fixos + liberações pontuais                                */
/* ------------------------------------------------------------------ */

export async function listarClientesFixos(): Promise<ClienteFixo[]> {
  return (await repo()).listarClientesFixos();
}

export async function salvarClienteFixo(
  dados: Omit<ClienteFixo, 'id' | 'criadoEm'> & { id?: string },
): Promise<ClienteFixo> {
  if (!Number.isInteger(dados.diaSemana) || dados.diaSemana < 0 || dados.diaSemana > 6) {
    throw new Error('Dia da semana inválido');
  }
  if (!/^\d{2}:\d{2}$/.test(dados.hora)) throw new Error('Horário inválido (use HH:mm)');
  const nome = dados.nome.trim();
  if (nome.length < 2) throw new Error('Informe o nome');

  const lista = await listarClientesFixos();
  const conflito = lista.find(
    (f) => f.ativo && f.id !== dados.id && f.diaSemana === dados.diaSemana && f.hora === dados.hora,
  );
  if (dados.ativo && conflito) throw new Error('Já existe um cliente fixo neste dia e horário.');

  const { id, ...resto } = dados;
  const registro = {
    ...resto,
    nome,
    whatsapp: dados.whatsapp ? normalizarWhatsapp(dados.whatsapp) : undefined,
  };
  const r = await repo();
  if (id) {
    if (!(await r.getClienteFixo(id))) throw new Error('Cliente fixo não encontrado');
    return r.atualizarClienteFixo(id, registro);
  }
  return r.inserirClienteFixo(registro);
}

export async function removerClienteFixo(id: string): Promise<void> {
  await (await repo()).removerClienteFixo(id);
}

export async function listarExcecoesFixos(periodo?: Periodo): Promise<FixoExcecao[]> {
  return (await repo()).listarExcecoesFixos(periodo);
}

/** "Liberar apenas nesta data" — reabre o slot do fixo só nesse dia. */
export async function liberarFixoNaData(clienteFixoId: string, data: string): Promise<FixoExcecao> {
  const r = await repo();
  const fixo = await r.getClienteFixo(clienteFixoId);
  if (!fixo) throw new Error('Cliente fixo não encontrado');
  if (diaDaSemana(data) !== fixo.diaSemana) {
    throw new Error('A data não cai no dia da semana deste cliente fixo');
  }
  return r.inserirExcecaoFixo(clienteFixoId, data);
}

/** Desfaz a liberação (o fixo volta a ocupar o horário nessa data). */
export async function removerExcecaoFixo(id: string): Promise<void> {
  await (await repo()).removerExcecaoFixo(id);
}

/* ------------------------------------------------------------------ */
/* Bloqueios                                                           */
/* ------------------------------------------------------------------ */

export async function listarBloqueios(filtro?: string | Periodo): Promise<Bloqueio[]> {
  const periodo = typeof filtro === 'string' ? { de: filtro, ate: filtro } : filtro;
  return (await repo()).listarBloqueios(periodo);
}

/**
 * Grava o bloqueio. ATENÇÃO: use criarBloqueio() de src/services/agenda.ts,
 * que verifica conflitos e exige confirmação do barbeiro.
 */
export async function salvarBloqueio(dados: Omit<Bloqueio, 'id' | 'criadoEm'>): Promise<Bloqueio> {
  if (dados.tipo === 'TURNO' && !dados.turno) throw new Error('Informe o turno do bloqueio');
  if (dados.tipo === 'HORARIO' && !dados.horarios?.length) {
    throw new Error('Informe ao menos um horário para bloquear');
  }
  return (await repo()).inserirBloqueio(dados);
}

export async function removerBloqueio(id: string): Promise<void> {
  await (await repo()).removerBloqueio(id);
}

/* ------------------------------------------------------------------ */
/* Agendamentos                                                        */
/* ------------------------------------------------------------------ */

export async function listarAgendamentos(filtro?: FiltroAgendamentos): Promise<Agendamento[]> {
  const lista = await (await repo()).listarAgendamentos({
    ...filtro,
    whatsapp: filtro?.whatsapp ? normalizarWhatsapp(filtro.whatsapp) : undefined,
  });
  return lista.sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora));
}

export async function getAgendamento(id: string): Promise<Agendamento | undefined> {
  return (await (await repo()).getAgendamento(id)) ?? undefined;
}

/**
 * Insere sob trava da data. NÃO calcula disponibilidade nem preço — use
 * agendar()/encaixar() em src/services/agenda.ts, que revalidam tudo.
 */
export async function inserirAgendamento(
  dados: NovoAgendamento,
  validar: (agendamentosDaData: Agendamento[]) => void = () => {},
): Promise<Agendamento> {
  return (await repo()).inserirAgendamentoComTrava(
    { ...dados, whatsapp: normalizarWhatsapp(dados.whatsapp) },
    validar,
  );
}
