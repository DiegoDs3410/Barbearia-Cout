/**
 * Repositório PostgreSQL (Prisma) — SOMENTE SERVIDOR.
 * Só traduz entre as linhas do banco e os modelos de domínio (src/types/models.ts).
 */
import 'server-only';
import type {
  Agendamento as AgendamentoDb,
  Assinatura as AssinaturaDb,
  BloqueioAgenda as BloqueioDb,
  ClienteFixo as ClienteFixoDb,
  ClienteVip as ClienteVipDb,
  Plano as PlanoDb,
  Prisma,
  Servico as ServicoDb,
} from '@/generated/prisma/client';
import { semanaDe } from '@/lib/datetime';
import type { Turno } from '@/lib/config';
import { getPrisma } from '@/lib/prisma';
import type {
  Agendamento,
  Assinatura,
  Bloqueio,
  ClienteFixo,
  ClienteVip,
  GradeSemanal,
  Plano,
  ServicoAvulso,
} from '@/types/models';
import type {
  ContextoTrava,
  NovaAssinatura,
  NovoAgendamento,
  NovoClienteFixo,
  NovoClienteVip,
  OpcoesTrava,
  Periodo,
  Repositorio,
} from './repositorio';

/* --------------------------- conversões --------------------------- */

/** "YYYY-MM-DD" → Date (coluna DATE, meia-noite UTC). */
const paraDate = (data: string) => new Date(`${data}T00:00:00.000Z`);
/** Date (coluna DATE) → "YYYY-MM-DD". */
const deDate = (d: Date) => d.toISOString().slice(0, 10);
const isoOuUndef = (d: Date | null) => (d ? d.toISOString() : undefined);
const periodoWhere = (p?: Periodo) => (p ? { gte: paraDate(p.de), lte: paraDate(p.ate) } : undefined);

function servicoDeDb(s: ServicoDb): ServicoAvulso {
  return {
    id: s.id,
    nome: s.nome,
    descricao: s.descricao ?? undefined,
    componentes: s.componentes,
    precoCentavos: s.preco,
    duracaoMin: s.duracaoMinutos,
    ativo: s.ativo,
  };
}

function planoDeDb(p: PlanoDb): Plano {
  return {
    id: p.slug,
    nome: p.nome,
    descricao: p.descricao ?? undefined,
    precoCentavos: p.preco,
    servicos: p.servicosInclusos,
    creditosPorCiclo: p.usosPorMes,
    cor: p.cor,
    ativo: p.ativo,
  };
}

function assinaturaDeDb(a: AssinaturaDb): Assinatura {
  return {
    id: a.id,
    nome: a.nomeCliente,
    whatsapp: a.whatsapp,
    planoId: a.planoId,
    valorCentavos: a.valor,
    status: a.status,
    criadoEm: a.criadoEm.toISOString(),
    inicio: isoOuUndef(a.dataInicio),
    fim: isoOuUndef(a.dataValidade),
    creditosRestantes: a.creditosRestantes,
    codigo: a.codigo ?? undefined,
  };
}

function assinaturaParaDb(a: Partial<NovaAssinatura>): Prisma.AssinaturaUncheckedUpdateInput {
  const d: Prisma.AssinaturaUncheckedUpdateInput = {};
  if (a.nome !== undefined) d.nomeCliente = a.nome;
  if (a.whatsapp !== undefined) d.whatsapp = a.whatsapp;
  if (a.planoId !== undefined) d.planoId = a.planoId;
  if (a.valorCentavos !== undefined) d.valor = a.valorCentavos;
  if (a.status !== undefined) d.status = a.status;
  if (a.creditosRestantes !== undefined) d.creditosRestantes = a.creditosRestantes;
  if ('inicio' in a) d.dataInicio = a.inicio ? new Date(a.inicio) : null;
  if ('fim' in a) d.dataValidade = a.fim ? new Date(a.fim) : null;
  if ('codigo' in a) d.codigo = a.codigo ?? null;
  return d;
}

function fixoDeDb(f: ClienteFixoDb): ClienteFixo {
  return {
    id: f.id,
    nome: f.nome,
    whatsapp: f.whatsapp ?? undefined,
    assinaturaId: f.assinaturaId ?? undefined,
    diaSemana: f.diaSemana,
    hora: f.horario,
    servicos: f.servicos,
    ativo: f.ativo,
    criadoEm: f.criadoEm.toISOString(),
  };
}

function fixoParaDb(f: NovoClienteFixo) {
  return {
    nome: f.nome,
    whatsapp: f.whatsapp ?? null,
    assinaturaId: f.assinaturaId ?? null,
    diaSemana: f.diaSemana,
    horario: f.hora,
    servicos: f.servicos ?? [],
    ativo: f.ativo,
  };
}

function bloqueioDeDb(b: BloqueioDb): Bloqueio {
  return {
    id: b.id,
    data: deDate(b.data),
    tipo: b.tipo,
    turno: b.turno ?? undefined,
    horarios: b.tipo === 'HORARIO' ? b.horarios : undefined,
    motivo: b.motivo ?? undefined,
    criadoEm: b.criadoEm.toISOString(),
  };
}

function vipDeDb(v: ClienteVipDb): ClienteVip {
  return {
    id: v.id,
    nome: v.nome,
    whatsapp: v.whatsapp,
    codigo: v.codigo,
    ativo: v.ativo,
    observacao: v.observacao ?? undefined,
    criadoEm: v.criadoEm.toISOString(),
  };
}

function vipParaDb(v: Partial<NovoClienteVip>) {
  const d: { nome?: string; whatsapp?: string; codigo?: string; ativo?: boolean; observacao?: string | null } = {};
  if (v.nome !== undefined) d.nome = v.nome;
  if (v.whatsapp !== undefined) d.whatsapp = v.whatsapp;
  if (v.codigo !== undefined) d.codigo = v.codigo;
  if (v.ativo !== undefined) d.ativo = v.ativo;
  if ('observacao' in v) d.observacao = v.observacao ?? null;
  return d;
}

function agendamentoDeDb(a: AgendamentoDb): Agendamento {
  return {
    id: a.id,
    data: deDate(a.data),
    hora: a.horario,
    duracaoMin: a.duracaoMinutos,
    nome: a.nomeCliente,
    whatsapp: a.whatsapp,
    servicos: a.servicos,
    valorCentavos: a.valorCobrado,
    assinaturaId: a.assinaturaId ?? undefined,
    status: a.status,
    creditoConsumido: a.creditoConsumido,
    expiraEm: isoOuUndef(a.expiraEm),
    pagamentoConfirmadoEm: isoOuUndef(a.pagamentoConfirmadoEm),
    formaPagamento: a.formaPagamento === 'DINHEIRO' ? 'DINHEIRO' : 'PIX',
    criadoEm: a.criadoEm.toISOString(),
  };
}

function agendamentoParaDb(a: Partial<NovoAgendamento>): Prisma.AgendamentoUncheckedUpdateInput {
  const d: Prisma.AgendamentoUncheckedUpdateInput = {};
  if (a.data !== undefined) d.data = paraDate(a.data);
  if (a.hora !== undefined) d.horario = a.hora;
  if (a.duracaoMin !== undefined) d.duracaoMinutos = a.duracaoMin;
  if (a.nome !== undefined) d.nomeCliente = a.nome;
  if (a.whatsapp !== undefined) d.whatsapp = a.whatsapp;
  if (a.servicos !== undefined) d.servicos = a.servicos;
  if (a.valorCentavos !== undefined) d.valorCobrado = a.valorCentavos;
  if ('assinaturaId' in a) d.assinaturaId = a.assinaturaId ?? null;
  if (a.status !== undefined) d.status = a.status;
  if (a.creditoConsumido !== undefined) d.creditoConsumido = a.creditoConsumido;
  if ('expiraEm' in a) d.expiraEm = a.expiraEm ? new Date(a.expiraEm) : null;
  if ('pagamentoConfirmadoEm' in a) d.pagamentoConfirmadoEm = a.pagamentoConfirmadoEm ? new Date(a.pagamentoConfirmadoEm) : null;
  if (a.formaPagamento !== undefined) d.formaPagamento = a.formaPagamento;
  return d;
}

type Tx = Prisma.TransactionClient;

/**
 * Travas exclusivas (liberadas no fim da transação): por data — duas reservas
 * simultâneas no mesmo dia são serializadas — e por assinatura (limite semanal).
 * Devolve o contexto relido dentro da trava.
 */
async function travarERelerContexto(
  tx: Tx,
  data: string,
  opcoes: OpcoesTrava | undefined,
  excluirId?: string,
): Promise<ContextoTrava> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`agenda:${data}`}))`;
  const semId = excluirId ? { id: { not: excluirId } } : {};
  const doDia = await tx.agendamento.findMany({ where: { data: paraDate(data), ...semId } });
  let usos: AgendamentoDb[] = [];
  if (opcoes?.assinaturaId) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`assinatura:${opcoes.assinaturaId}`}))`;
    const semana = opcoes.semana ?? semanaDe(data);
    usos = await tx.agendamento.findMany({
      where: { assinaturaId: opcoes.assinaturaId, data: periodoWhere(semana), ...semId },
    });
  }
  return { agendamentosDaData: doDia.map(agendamentoDeDb), usosDoPlanoNaSemana: usos.map(agendamentoDeDb) };
}

/* --------------------------- repositório --------------------------- */

/** Transações interativas: folga para o "cold start" do Neon. */
const OPCOES_TX = { maxWait: 10_000, timeout: 20_000 } as const;

export function criarRepositorioPrisma(): Repositorio {
  const db = getPrisma();

  return {
    async lerConfiguracoes() {
      const c = await db.configuracao.findUnique({ where: { id: 1 } });
      if (!c) return null;
      return {
        nomeBarbearia: c.nomeBarbearia ?? undefined,
        pixChave: c.chavePix,
        whatsappOficial: c.whatsappOficial ?? undefined,
        turnos: c.turnosPadrao as unknown as Turno[],
        grade: c.grade as unknown as GradeSemanal,
        duracaoSlotMin: c.duracaoSlotMin,
        antecedenciaMinimaMin: c.antecedenciaMinimaMin,
        reservaPagamentoMin: c.reservaPagamentoMin,
      };
    },
    async gravarConfiguracoes(c) {
      const dados = {
        nomeBarbearia: c.nomeBarbearia?.trim() || null,
        reservaPagamentoMin: c.reservaPagamentoMin,
        chavePix: c.pixChave,
        whatsappOficial: c.whatsappOficial ?? null,
        turnosPadrao: c.turnos as unknown as Prisma.InputJsonValue,
        grade: c.grade as unknown as Prisma.InputJsonValue,
        duracaoSlotMin: c.duracaoSlotMin,
        antecedenciaMinimaMin: c.antecedenciaMinimaMin,
      };
      await db.configuracao.upsert({ where: { id: 1 }, create: { id: 1, ...dados }, update: dados });
    },

    async listarServicos() {
      return (await db.servico.findMany({ orderBy: [{ ordem: 'asc' }, { nome: 'asc' }] })).map(servicoDeDb);
    },
    async salvarServico(s) {
      const dados = {
        nome: s.nome,
        descricao: s.descricao?.trim() || null,
        componentes: s.componentes,
        preco: s.precoCentavos,
        duracaoMinutos: s.duracaoMin,
        ativo: s.ativo,
      };
      const existe = await db.servico.findUnique({ where: { id: s.id }, select: { id: true } });
      if (existe) return servicoDeDb(await db.servico.update({ where: { id: s.id }, data: dados }));
      const ultimo = await db.servico.aggregate({ _max: { ordem: true } });
      return servicoDeDb(
        await db.servico.create({ data: { id: s.id, ...dados, ordem: (ultimo._max.ordem ?? -1) + 1 } }),
      );
    },
    async removerServico(id) {
      await db.servico.delete({ where: { id } });
    },

    async listarPlanos() {
      return (await db.plano.findMany({ orderBy: { ordem: 'asc' } })).map(planoDeDb);
    },
    async atualizarPrecoPlano(id, preco) {
      await db.plano.update({ where: { slug: id }, data: { preco } });
    },
    async salvarPlano(p) {
      const dados = {
        nome: p.nome,
        descricao: p.descricao?.trim() || null,
        preco: p.precoCentavos,
        usosPorMes: p.creditosPorCiclo,
        servicosInclusos: p.servicos,
        cor: p.cor,
        ativo: p.ativo,
      };
      const existe = await db.plano.findUnique({ where: { slug: p.id }, select: { id: true } });
      if (existe) return planoDeDb(await db.plano.update({ where: { slug: p.id }, data: dados }));
      const ultimo = await db.plano.aggregate({ _max: { ordem: true } });
      return planoDeDb(await db.plano.create({ data: { slug: p.id, ...dados, ordem: (ultimo._max.ordem ?? -1) + 1 } }));
    },

    async listarAssinaturas(filtro) {
      const linhas = await db.assinatura.findMany({
        where: {
          whatsapp: filtro?.whatsapp,
          status: filtro?.status ? { in: filtro.status } : undefined,
        },
        orderBy: { criadoEm: 'desc' },
      });
      return linhas.map(assinaturaDeDb);
    },
    async getAssinaturaPorCodigo(codigo) {
      const a = await db.assinatura.findUnique({ where: { codigo } });
      return a ? assinaturaDeDb(a) : null;
    },
    async getAssinatura(id) {
      const a = await db.assinatura.findUnique({ where: { id } });
      return a ? assinaturaDeDb(a) : null;
    },
    async inserirAssinatura(dados) {
      const a = await db.assinatura.create({
        data: {
          nomeCliente: dados.nome,
          whatsapp: dados.whatsapp,
          planoId: dados.planoId,
          valor: dados.valorCentavos,
          status: dados.status,
          creditosRestantes: dados.creditosRestantes,
          dataInicio: dados.inicio ? new Date(dados.inicio) : null,
          dataValidade: dados.fim ? new Date(dados.fim) : null,
          codigo: dados.codigo ?? null,
        },
      });
      return assinaturaDeDb(a);
    },
    async atualizarAssinatura(id, parcial) {
      return assinaturaDeDb(await db.assinatura.update({ where: { id }, data: assinaturaParaDb(parcial) }));
    },
    async removerAssinatura(id) {
      await db.assinatura.delete({ where: { id } });
    },
    async expirarVencidas(agora) {
      await db.assinatura.updateMany({
        where: { status: 'ATIVA', dataValidade: { lte: agora } },
        data: { status: 'EXPIRADA', creditosRestantes: 0 },
      });
    },

    async listarClientesVip() {
      return (await db.clienteVip.findMany({ orderBy: { nome: 'asc' } })).map(vipDeDb);
    },
    async getClienteVip(id) {
      const v = await db.clienteVip.findUnique({ where: { id } });
      return v ? vipDeDb(v) : null;
    },
    async getClienteVipPorCodigo(codigo) {
      const v = await db.clienteVip.findUnique({ where: { codigo } });
      return v ? vipDeDb(v) : null;
    },
    async inserirClienteVip(dados) {
      return vipDeDb(
        await db.clienteVip.create({
          data: { nome: dados.nome, whatsapp: dados.whatsapp, codigo: dados.codigo, ativo: dados.ativo, observacao: dados.observacao ?? null },
        }),
      );
    },
    async atualizarClienteVip(id, parcial) {
      return vipDeDb(await db.clienteVip.update({ where: { id }, data: vipParaDb(parcial) }));
    },
    async removerClienteVip(id) {
      await db.clienteVip.delete({ where: { id } });
    },

    async listarClientesFixos() {
      return (await db.clienteFixo.findMany({ orderBy: [{ diaSemana: 'asc' }, { horario: 'asc' }] })).map(fixoDeDb);
    },
    async getClienteFixo(id) {
      const f = await db.clienteFixo.findUnique({ where: { id } });
      return f ? fixoDeDb(f) : null;
    },
    async inserirClienteFixo(dados) {
      return fixoDeDb(await db.clienteFixo.create({ data: fixoParaDb(dados) }));
    },
    async atualizarClienteFixo(id, dados) {
      return fixoDeDb(await db.clienteFixo.update({ where: { id }, data: fixoParaDb(dados) }));
    },
    async removerClienteFixo(id) {
      // As liberações pontuais caem junto (onDelete: Cascade).
      await db.clienteFixo.delete({ where: { id } });
    },
    async listarExcecoesFixos(periodo) {
      const linhas = await db.liberacaoPontual.findMany({ where: { data: periodoWhere(periodo) }, orderBy: { data: 'asc' } });
      return linhas.map((e) => ({ id: e.id, clienteFixoId: e.clienteFixoId, data: deDate(e.data) }));
    },
    async inserirExcecaoFixo(clienteFixoId, data) {
      const e = await db.liberacaoPontual.upsert({
        where: { clienteFixoId_data: { clienteFixoId, data: paraDate(data) } },
        create: { clienteFixoId, data: paraDate(data) },
        update: {},
      });
      return { id: e.id, clienteFixoId: e.clienteFixoId, data: deDate(e.data) };
    },
    async removerExcecaoFixo(id) {
      await db.liberacaoPontual.delete({ where: { id } });
    },

    async listarBloqueios(periodo) {
      const linhas = await db.bloqueioAgenda.findMany({
        where: { data: periodoWhere(periodo) },
        orderBy: [{ data: 'asc' }, { criadoEm: 'asc' }],
      });
      return linhas.map(bloqueioDeDb);
    },
    async inserirBloqueio(dados) {
      const b = await db.bloqueioAgenda.create({
        data: {
          data: paraDate(dados.data),
          tipo: dados.tipo,
          turno: dados.tipo === 'TURNO' ? (dados.turno ?? null) : null,
          horarios: dados.tipo === 'HORARIO' ? (dados.horarios ?? []) : [],
          motivo: dados.motivo ?? null,
        },
      });
      return bloqueioDeDb(b);
    },
    async removerBloqueio(id) {
      await db.bloqueioAgenda.delete({ where: { id } });
    },

    async listarHorariosExtras(periodo) {
      const linhas = await db.horarioExtra.findMany({
        where: { data: periodoWhere(periodo) },
        orderBy: [{ data: 'asc' }, { horario: 'asc' }],
      });
      return linhas.map((e) => ({ id: e.id, data: deDate(e.data), hora: e.horario }));
    },
    async inserirHorarioExtra(data, hora) {
      const e = await db.horarioExtra.upsert({
        where: { data_horario: { data: paraDate(data), horario: hora } },
        create: { data: paraDate(data), horario: hora },
        update: {},
      });
      return { id: e.id, data: deDate(e.data), hora: e.horario };
    },
    async removerHorarioExtra(id) {
      await db.horarioExtra.delete({ where: { id } });
    },

    async listarAgendamentos(filtro) {
      const linhas = await db.agendamento.findMany({
        where: {
          data: filtro?.data ? paraDate(filtro.data) : periodoWhere(filtro?.periodo),
          whatsapp: filtro?.whatsapp,
          status: filtro?.status ? { in: filtro.status } : undefined,
        },
        orderBy: [{ data: 'asc' }, { horario: 'asc' }],
      });
      return linhas.map(agendamentoDeDb);
    },
    async getAgendamento(id) {
      const a = await db.agendamento.findUnique({ where: { id } });
      return a ? agendamentoDeDb(a) : null;
    },
    async inserirAgendamentoComTrava(dados, validar, opcoes) {
      return db.$transaction(async (tx) => {
        validar(await travarERelerContexto(tx, dados.data, opcoes));
        const novo = await tx.agendamento.create({
          data: {
            data: paraDate(dados.data),
            horario: dados.hora,
            duracaoMinutos: dados.duracaoMin,
            nomeCliente: dados.nome,
            whatsapp: dados.whatsapp,
            servicos: dados.servicos,
            valorCobrado: dados.valorCentavos,
            assinaturaId: dados.assinaturaId ?? null,
            status: dados.status,
            creditoConsumido: dados.creditoConsumido,
            expiraEm: dados.expiraEm ? new Date(dados.expiraEm) : null,
            pagamentoConfirmadoEm: dados.pagamentoConfirmadoEm ? new Date(dados.pagamentoConfirmadoEm) : null,
            formaPagamento: dados.formaPagamento ?? 'PIX',
          },
        });
        return agendamentoDeDb(novo);
      }, OPCOES_TX);
    },
    async atualizarAgendamentoComTrava(id, dataAlvo, montar, opcoes) {
      return db.$transaction(async (tx) => {
        const ctx = await travarERelerContexto(tx, dataAlvo, opcoes, id);
        // Relido depois da trava: o estado atual é o que vale.
        const linha = await tx.agendamento.findUnique({ where: { id } });
        if (!linha) throw new Error('Agendamento não encontrado');
        const atual = agendamentoDeDb(linha);
        const { parcial, devolverCredito } = montar(atual, ctx);
        if (devolverCredito && atual.assinaturaId && atual.creditoConsumido) {
          await tx.assinatura.update({
            where: { id: atual.assinaturaId },
            data: { creditosRestantes: { increment: 1 } },
          });
        }
        return agendamentoDeDb(await tx.agendamento.update({ where: { id }, data: agendamentoParaDb(parcial) }));
      }, OPCOES_TX);
    },
    async removerAgendamento(id) {
      return db.$transaction(async (tx) => {
        const linha = await tx.agendamento.findUnique({ where: { id } });
        if (!linha) throw new Error('Agendamento não encontrado');
        if (linha.creditoConsumido && linha.assinaturaId) {
          await tx.assinatura.update({
            where: { id: linha.assinaturaId },
            data: { creditosRestantes: { increment: 1 } },
          });
        }
        await tx.agendamento.delete({ where: { id } });
        return agendamentoDeDb(linha);
      }, OPCOES_TX);
    },
    async expirarPagamentosPendentes(agora) {
      await db.agendamento.updateMany({
        where: { status: 'PENDENTE_PAGAMENTO', expiraEm: { lte: agora } },
        data: { status: 'EXPIRADO' },
      });
    },
    async atualizarAgendamentoSeStatus(id, statusEsperado, parcial) {
      const r = await db.agendamento.updateMany({
        where: { id, status: statusEsperado },
        data: agendamentoParaDb(parcial) as Prisma.AgendamentoUncheckedUpdateManyInput,
      });
      if (r.count === 0) {
        if (!(await db.agendamento.findUnique({ where: { id }, select: { id: true } }))) {
          throw new Error('Agendamento não encontrado');
        }
        return null;
      }
      return agendamentoDeDb(await db.agendamento.findUniqueOrThrow({ where: { id } }));
    },
    async concluirComCredito(agendamentoId, assinaturaId, agora) {
      class SemCredito extends Error {}
      try {
        return await db.$transaction(async (tx) => {
          const ag = await tx.agendamento.updateMany({
            where: { id: agendamentoId, status: 'AGENDADO' },
            data: { status: 'CONCLUIDO', creditoConsumido: true },
          });
          if (ag.count === 0) return 'status_mudou' as const;
          // UPDATE ... WHERE creditosRestantes > 0 — atômico, nunca fica negativo.
          const cred = await tx.assinatura.updateMany({
            where: { id: assinaturaId, status: 'ATIVA', creditosRestantes: { gt: 0 }, dataValidade: { gt: agora } },
            data: { creditosRestantes: { decrement: 1 } },
          });
          if (cred.count === 0) throw new SemCredito(); // desfaz a conclusão
          return 'concluido' as const;
        }, OPCOES_TX);
      } catch (e) {
        if (e instanceof SemCredito) return 'sem_credito';
        throw e;
      }
    },
  };
}
