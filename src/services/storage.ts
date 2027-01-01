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
import { diaDaSemana, horaParaMinutos } from '@/lib/datetime';
import { configuracoesPadrao } from '@/lib/padroes';
import { normalizarWhatsapp } from '@/lib/phone';
import { gerarCodigo, gerarSlug, PLANOS, REGEX_CODIGO, servicosIndividuais } from '@/lib/plans';
import { sanitizarTexto } from '@/utils/pix';
import { gerarCodigoAcesso } from './codigo-acesso';
import type {
  Agendamento,
  Assinatura,
  Bloqueio,
  ClienteFixo,
  Configuracoes,
  FixoExcecao,
  GradeSemanal,
  HorarioExtra,
  Plano,
  PlanoId,
  ServicoAvulso,
} from '@/types/models';
import {
  getRepositorio,
  type ContextoTrava,
  type FiltroAgendamentos,
  type NovoAgendamento,
  type OpcoesTrava,
  type Periodo,
} from './repositorio';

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
  if (!Number.isInteger(nova.duracaoSlotMin) || nova.duracaoSlotMin < 10 || nova.duracaoSlotMin > 240) {
    throw new Error('Intervalo da grade deve ficar entre 10 e 240 minutos');
  }
  if (!Number.isInteger(nova.reservaPagamentoMin) || nova.reservaPagamentoMin < 5 || nova.reservaPagamentoMin > 1440) {
    throw new Error('Prazo para pagar o Pix deve ficar entre 5 e 1440 minutos');
  }
  if (!Number.isInteger(nova.antecedenciaMinimaMin) || nova.antecedenciaMinimaMin < 0 || nova.antecedenciaMinimaMin > 10080) {
    throw new Error('Antecedência mínima inválida');
  }
  if (nova.nomeBarbearia !== undefined && nova.nomeBarbearia.trim().length > 60) {
    throw new Error('Nome da barbearia muito longo (máx. 60)');
  }
  validarGrade(nova.grade);
  for (const t of nova.turnos) {
    if (horaParaMinutos(t.inicio) >= horaParaMinutos(t.fim)) throw new Error(`Turno ${t.nome}: início deve ser antes do fim`);
  }
  await (await repo()).gravarConfiguracoes(nova);
  return nova;
}

const NOMES_DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

/** Abertura < fechamento e almoço (se houver) dentro do expediente. */
export function validarGrade(grade: GradeSemanal): void {
  if (!Array.isArray(grade) || grade.length !== 7) throw new Error('Grade semanal inválida');
  grade.forEach((d, i) => {
    if (!d.aberto) return;
    const ab = horaParaMinutos(d.abertura);
    const fe = horaParaMinutos(d.fechamento);
    if (!(ab < fe)) throw new Error(`${NOMES_DIAS[i]}: a abertura deve ser antes do fechamento`);
    if (!!d.intervaloInicio !== !!d.intervaloFim) throw new Error(`${NOMES_DIAS[i]}: informe início e fim do almoço`);
    if (d.intervaloInicio && d.intervaloFim) {
      const ii = horaParaMinutos(d.intervaloInicio);
      const fi = horaParaMinutos(d.intervaloFim);
      if (!(ii < fi) || ii < ab || fi > fe) {
        throw new Error(`${NOMES_DIAS[i]}: o almoço deve ficar dentro do expediente`);
      }
    }
  });
}

/** Nome da barbearia efetivo: o salvo no admin tem prioridade. */
export async function getNomeBarbearia(): Promise<string> {
  return (await getConfiguracoes()).nomeBarbearia?.trim() || BARBEARIA.nome;
}

/** Nome do recebedor no Pix (sem acentos, ≤ 25), derivado do nome salvo. */
export async function getNomeRecebedorPix(): Promise<string> {
  const nome = (await getConfiguracoes()).nomeBarbearia?.trim();
  return (nome && sanitizarTexto(nome, 25)) || BARBEARIA.pixNomeRecebedor;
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
  if (!Number.isInteger(servico.duracaoMin) || servico.duracaoMin < 5 || servico.duracaoMin > 480) {
    throw new Error('Duração deve ficar entre 5 e 480 minutos');
  }
  if (servico.nome.trim().length < 2) throw new Error('Informe o nome do serviço');
  if (servico.componentes.length === 0 || !servico.componentes.every((c) => REGEX_CODIGO.test(c))) {
    throw new Error('Serviço sem código válido');
  }
  return (await repo()).salvarServico({ ...servico, nome: servico.nome.trim() });
}

export interface DadosServicoAdmin {
  /** Ausente = novo serviço. */
  id?: string;
  nome: string;
  descricao?: string;
  precoCentavos: number;
  duracaoMin: number;
  ativo: boolean;
  /** Só para combos (2+ códigos de serviços individuais). Vazio = individual. */
  combo?: string[];
}

/**
 * Cria/edita um serviço pelo /admin. Individual novo ganha um código gerado do
 * nome (estável: renomear depois não muda o código, preservando o histórico).
 */
export async function salvarServicoAdmin(dados: DadosServicoAdmin): Promise<ServicoAvulso> {
  const catalogo = await listarServicos();
  const individuais = servicosIndividuais(catalogo);
  const nome = dados.nome.trim();
  const base = {
    nome,
    descricao: dados.descricao?.trim() || undefined,
    precoCentavos: dados.precoCentavos,
    duracaoMin: dados.duracaoMin,
    ativo: dados.ativo,
  };

  if (dados.id) {
    const atual = catalogo.find((s) => s.id === dados.id);
    if (!atual) throw new Error('Serviço não encontrado');
    let componentes = atual.componentes;
    if (atual.componentes.length > 1 && dados.combo?.length) componentes = validarCombo(dados.combo, individuais, catalogo, atual.id);
    return salvarServico({ ...atual, ...base, componentes });
  }

  let componentes: string[];
  if (dados.combo && dados.combo.length > 0) {
    componentes = validarCombo(dados.combo, individuais, catalogo);
  } else {
    const codigo = gerarCodigo(nome);
    if (!REGEX_CODIGO.test(codigo)) throw new Error('Use um nome com letras ou números');
    if (individuais.some((s) => s.componentes[0] === codigo)) throw new Error(`Já existe um serviço "${nome}"`);
    componentes = [codigo];
  }
  return salvarServico({ id: idUnico(gerarSlug(nome) || 'servico', catalogo.map((s) => s.id)), ...base, componentes });
}

function validarCombo(codigos: string[], individuais: ServicoAvulso[], catalogo: ServicoAvulso[], proprioId?: string): string[] {
  const unicos = [...new Set(codigos)];
  if (unicos.length < 2) throw new Error('Um combo precisa de pelo menos 2 serviços');
  if (!unicos.every((c) => individuais.some((s) => s.componentes[0] === c))) throw new Error('Combo com serviço desconhecido');
  const mesmo = catalogo.find(
    (s) => s.id !== proprioId && s.componentes.length === unicos.length && unicos.every((c) => s.componentes.includes(c)),
  );
  if (mesmo) throw new Error(`Já existe o combo "${mesmo.nome}" com esses serviços`);
  return unicos;
}

function idUnico(base: string, usados: string[]): string {
  if (!usados.includes(base)) return base;
  for (let n = 2; ; n++) if (!usados.includes(`${base}-${n}`)) return `${base}-${n}`;
}

/** Serviços base ativos que o cliente pode escolher (individuais). */
export async function codigosServicosAtivos(): Promise<string[]> {
  return servicosIndividuais((await listarServicos()).filter((s) => s.ativo)).map((s) => s.componentes[0]);
}

/** Recusa serviço desconhecido ou desativado (validação no servidor). */
export async function validarServicosAtivos(servicos: string[]): Promise<void> {
  const ativos = await codigosServicosAtivos();
  const invalido = servicos.find((s) => !ativos.includes(s));
  if (invalido) throw new Error('Um dos serviços escolhidos não está disponível no momento');
}

export async function atualizarPrecoServico(id: string, precoCentavos: number): Promise<ServicoAvulso> {
  const atual = await getServico(id);
  if (!atual) throw new Error('Serviço não encontrado');
  return salvarServico({ ...atual, precoCentavos });
}

/* ------------------------------------------------------------------ */
/* Planos (tabela Plano; lib/plans.ts é o fallback e a fonte do seed)   */
/* ------------------------------------------------------------------ */

/** Todos os planos (ativos e inativos) na ordem do banco. Banco vazio → planos oficiais. */
export async function listarPlanos(): Promise<Plano[]> {
  const doBanco = await (await repo()).listarPlanos();
  return doBanco.length ? doBanco : PLANOS.map((p) => ({ ...p }));
}

/** Planos que aparecem no site e aceitam novas assinaturas. */
export async function listarPlanosAtivos(): Promise<Plano[]> {
  return (await listarPlanos()).filter((p) => p.ativo);
}

export async function getPlanoEfetivo(id: PlanoId): Promise<Plano> {
  const plano = (await listarPlanos()).find((p) => p.id === id);
  if (!plano) throw new Error('Plano não encontrado');
  return plano;
}

export async function salvarPrecoPlano(id: PlanoId, precoCentavos: number): Promise<void> {
  if (!Number.isInteger(precoCentavos) || precoCentavos <= 0) {
    throw new Error('Preço do plano deve ser um inteiro em centavos > 0');
  }
  await getPlanoEfetivo(id);
  await (await repo()).atualizarPrecoPlano(id, precoCentavos);
}

export interface DadosPlanoAdmin {
  /** Ausente = novo plano. */
  id?: PlanoId;
  nome: string;
  descricao?: string;
  precoCentavos: number;
  creditosPorCiclo: number;
  servicos: string[];
  cor: string;
  ativo: boolean;
}

/**
 * Cria/edita um plano. Mudanças de créditos valem a partir do próximo ciclo
 * (aprovação/renovação); assinaturas em andamento mantêm o saldo atual.
 */
export async function salvarPlano(dados: DadosPlanoAdmin): Promise<Plano> {
  const nome = dados.nome.trim();
  if (nome.length < 2 || nome.length > 40) throw new Error('Nome do plano deve ter de 2 a 40 caracteres');
  if (!Number.isInteger(dados.precoCentavos) || dados.precoCentavos <= 0) throw new Error('Preço do plano inválido');
  if (!Number.isInteger(dados.creditosPorCiclo) || dados.creditosPorCiclo < 1 || dados.creditosPorCiclo > 60) {
    throw new Error('Créditos por ciclo devem ficar entre 1 e 60');
  }
  if (!/^#[0-9a-fA-F]{6}$/.test(dados.cor)) throw new Error('Cor inválida');
  const servicos = [...new Set(dados.servicos)];
  const individuais = servicosIndividuais(await listarServicos()).map((s) => s.componentes[0]);
  if (servicos.length === 0) throw new Error('Escolha ao menos um serviço incluso');
  if (!servicos.every((s) => individuais.includes(s))) throw new Error('Serviço incluso desconhecido');

  const planos = await listarPlanos();
  let id = dados.id;
  if (id) {
    if (!planos.some((p) => p.id === id)) throw new Error('Plano não encontrado');
  } else {
    const base = gerarCodigo(nome);
    if (!REGEX_CODIGO.test(base)) throw new Error('Use um nome com letras ou números');
    id = base;
    for (let n = 2; planos.some((p) => p.id === id); n++) id = `${base.slice(0, 27)}_${n}`;
  }
  return (await repo()).salvarPlano({
    id,
    nome,
    descricao: dados.descricao?.trim() || undefined,
    precoCentavos: dados.precoCentavos,
    creditosPorCiclo: dados.creditosPorCiclo,
    servicos,
    cor: dados.cor.toUpperCase(),
    ativo: dados.ativo,
  });
}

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
  if (!plano.ativo) throw new Error('Este plano não está disponível no momento');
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

/** Código "PLANO-XXXXXX" que ainda não existe. */
async function novoCodigoPlano(): Promise<string> {
  const r = await repo();
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const codigo = gerarCodigoAcesso('PLANO');
    if (!(await r.getAssinaturaPorCodigo(codigo))) return codigo;
  }
  throw new Error('Não foi possível gerar o código do plano agora. Tente de novo.');
}

/** Gera (ou troca) o código do plano — também serve para assinaturas antigas sem código. */
export async function gerarCodigoAssinatura(id: string): Promise<Assinatura> {
  const a = await exigirAssinatura(id);
  if (a.status !== 'ATIVA') throw new Error('Só assinaturas ativas têm código');
  return (await repo()).atualizarAssinatura(id, { codigo: await novoCodigoPlano() });
}

/** Login com o código do plano: devolve a assinatura se estiver ativa e na validade. */
export async function getAssinaturaAtivaPorCodigo(codigo: string, agora: Date = new Date()): Promise<Assinatura | undefined> {
  await sincronizarExpiradas(agora);
  const a = await (await repo()).getAssinaturaPorCodigo(codigo);
  return a && a.status === 'ATIVA' && a.fim && new Date(a.fim) > agora ? a : undefined;
}

/** Aprovação pelo barbeiro: inicia o ciclo de 30 dias e libera os créditos. */
export async function aprovarAssinatura(id: string, agora: Date = new Date()): Promise<Assinatura> {
  const a = await exigirAssinatura(id);
  if (a.status !== 'PENDENTE') throw new Error('Só é possível aprovar assinaturas pendentes');
  const plano = await getPlanoEfetivo(a.planoId);
  return (await repo()).atualizarAssinatura(id, {
    status: 'ATIVA',
    codigo: a.codigo ?? (await novoCodigoPlano()),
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
    codigo: a.codigo ?? (await novoCodigoPlano()),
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

/** Ajuste manual do saldo de créditos (só assinatura ATIVA). */
export async function ajustarCreditos(id: string, saldo: number): Promise<Assinatura> {
  if (!Number.isInteger(saldo) || saldo < 0 || saldo > 99) throw new Error('Saldo deve ficar entre 0 e 99');
  const a = await exigirAssinatura(id);
  if (a.status !== 'ATIVA') throw new Error('Só é possível ajustar créditos de assinaturas ativas');
  return (await repo()).atualizarAssinatura(id, { creditosRestantes: saldo });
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
/* Horários extras                                                     */
/* ------------------------------------------------------------------ */

export async function listarHorariosExtras(filtro?: string | Periodo): Promise<HorarioExtra[]> {
  const periodo = typeof filtro === 'string' ? { de: filtro, ate: filtro } : filtro;
  return (await repo()).listarHorariosExtras(periodo);
}

/** Abre um horário só nesta data (ex.: sábado 07:30 antes da abertura). */
export async function salvarHorarioExtra(data: string, hora: string): Promise<HorarioExtra> {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) throw new Error('Horário inválido (use HH:mm)');
  return (await repo()).inserirHorarioExtra(data, hora);
}

export async function removerHorarioExtra(id: string): Promise<void> {
  await (await repo()).removerHorarioExtra(id);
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
  validar: (ctx: ContextoTrava) => void = () => {},
  opcoes?: OpcoesTrava,
): Promise<Agendamento> {
  return (await repo()).inserirAgendamentoComTrava(
    { ...dados, whatsapp: normalizarWhatsapp(dados.whatsapp) },
    validar,
    opcoes,
  );
}

/** Reservas aguardando Pix com prazo vencido → EXPIRADO (libera o horário). */
export async function expirarPagamentosPendentes(agora: Date = new Date()): Promise<void> {
  await (await repo()).expirarPagamentosPendentes(agora);
}

export async function contarPagamentosPendentes(agora: Date = new Date()): Promise<number> {
  await expirarPagamentosPendentes(agora);
  return (await (await repo()).listarAgendamentos({ status: ['PENDENTE_PAGAMENTO'] })).length;
}
