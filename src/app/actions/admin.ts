'use server';

/**
 * Server Actions do painel /admin. TODA action confere a sessão (cookie
 * httpOnly) antes de ler ou gravar — Server Actions são endpoints públicos.
 */
import { z } from 'zod';
import { adminAutenticado } from '@/lib/auth';
import type { Turno } from '@/lib/config';
import { diaDaSemana, hojeNaBarbearia, proximaOcorrenciaFixo } from '@/lib/datetime';
import { normalizarWhatsapp } from '@/lib/phone';
import {
  cancelarAgendamento,
  concluirAgendamento,
  consultarAssinante,
  cotarAgendamento,
  criarBloqueio,
  encaixar,
  horariosDaGrade,
  horariosParaEncaixe,
  linhaDoTempoAdmin,
  marcarFalta,
  type InfoAssinante,
  type ItemLinhaTempo,
  type ResultadoBloqueio,
} from '@/services/agenda';
import * as db from '@/services/storage';
import type {
  Agendamento,
  Assinatura,
  Bloqueio,
  ClienteFixo,
  FixoExcecao,
  Plano,
  Resultado,
  ServicoAvulso,
} from '@/types/models';
import type { ResultadoPreco } from '@/utils/pricing';
import {
  executarAction,
  zDadosAgendamento,
  zData,
  zHora,
  zId,
  zNome,
  zPlanoId,
  zServicoBase,
  zWhatsapp,
} from './comum';

async function executarAdmin<S extends z.ZodType, T>(
  esquema: S,
  entrada: unknown,
  fn: (dados: z.infer<S>) => Promise<T>,
): Promise<Resultado<T>> {
  if (!(await adminAutenticado())) return { ok: false, erro: 'Sessão expirada. Entre novamente no painel.' };
  return executarAction(esquema, entrada, fn);
}

const semEntrada = z.undefined();

/* ------------------------------ Resumo ------------------------------ */

export async function contarPendentesAction(): Promise<Resultado<number>> {
  return executarAdmin(semEntrada, undefined, () => db.contarAssinaturasPendentes());
}

/* ------------------------------ Agenda ------------------------------ */

export interface DadosAgendaDia {
  linha: ItemLinhaTempo[];
  doDia: Agendamento[];
  /** Assinaturas citadas nos agendamentos do dia. */
  assinaturas: Record<string, Pick<Assinatura, 'planoId' | 'creditosRestantes'>>;
  planos: Plano[];
  turnos: Turno[];
}

export async function agendaDoDiaAction(data: string): Promise<Resultado<DadosAgendaDia>> {
  return executarAdmin(zData, data, async (d) => {
    const [linha, doDia, planos, config] = await Promise.all([
      linhaDoTempoAdmin(d),
      db.listarAgendamentos({ data: d }),
      db.listarPlanos(),
      db.getConfiguracoes(),
    ]);
    const ids = [...new Set(doDia.map((a) => a.assinaturaId).filter((x): x is string => !!x))];
    const lista = await Promise.all(ids.map((id) => db.getAssinatura(id)));
    const assinaturas: DadosAgendaDia['assinaturas'] = {};
    for (const a of lista) if (a) assinaturas[a.id] = { planoId: a.planoId, creditosRestantes: a.creditosRestantes };
    return { linha, doDia, assinaturas, planos, turnos: config.turnos };
  });
}

export interface PreviaEncaixe {
  assinante: InfoAssinante | null;
  cotacao: ResultadoPreco | null;
  horarios: string[];
}

export async function previaEncaixeAction(entrada: {
  data: string;
  whatsapp: string;
  servicos: string[];
}): Promise<Resultado<PreviaEncaixe>> {
  return executarAdmin(
    z.object({ data: zData, whatsapp: z.string().max(30), servicos: z.array(zServicoBase).max(3) }),
    entrada,
    async ({ data, whatsapp, servicos }) => {
      const [assinante, cotacao, horarios] = await Promise.all([
        consultarAssinante(whatsapp),
        zWhatsapp.safeParse(whatsapp).success && servicos.length ? cotarAgendamento(whatsapp, servicos) : null,
        servicos.length ? horariosParaEncaixe(data, servicos) : [],
      ]);
      return { assinante, cotacao, horarios };
    },
  );
}

export async function encaixarAction(entrada: unknown): Promise<Resultado<Agendamento>> {
  return executarAdmin(zDadosAgendamento, entrada, (dados) => encaixar(dados));
}

export async function concluirAgendamentoAction(id: string): Promise<Resultado<Agendamento>> {
  return executarAdmin(zId, id, concluirAgendamento);
}

export async function marcarFaltaAction(id: string): Promise<Resultado<Agendamento>> {
  return executarAdmin(zId, id, marcarFalta);
}

export async function cancelarAgendamentoAction(id: string): Promise<Resultado<Agendamento>> {
  return executarAdmin(zId, id, cancelarAgendamento);
}

export async function liberarFixoNaDataAction(entrada: { clienteFixoId: string; data: string }): Promise<Resultado<FixoExcecao>> {
  return executarAdmin(z.object({ clienteFixoId: zId, data: zData }), entrada, ({ clienteFixoId, data }) =>
    db.liberarFixoNaData(clienteFixoId, data),
  );
}

/* ------------------------------ Horários / bloqueios ------------------------------ */

export interface DadosHorarios {
  turnos: Turno[];
  aberto: boolean;
  bloqueios: Bloqueio[];
  horarios: string[];
}

export async function dadosHorariosAction(data: string): Promise<Resultado<DadosHorarios>> {
  return executarAdmin(zData, data, async (d) => {
    const [config, bloqueios, horarios] = await Promise.all([
      db.getConfiguracoes(),
      db.listarBloqueios(d),
      horariosDaGrade(d),
    ]);
    return { turnos: config.turnos, aberto: !!config.grade[diaDaSemana(d)]?.aberto, bloqueios, horarios };
  });
}

const zNovoBloqueio = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('DIA'), data: zData, motivo: z.string().trim().max(60).optional() }),
  z.object({
    tipo: z.literal('TURNO'),
    data: zData,
    turno: z.enum(['MANHA', 'TARDE', 'NOITE']),
    motivo: z.string().trim().max(60).optional(),
  }),
  z.object({
    tipo: z.literal('HORARIO'),
    data: zData,
    horarios: z.array(zHora).min(1, 'Escolha ao menos um horário').max(48),
    motivo: z.string().trim().max(60).optional(),
  }),
]);

export async function criarBloqueioAction(entrada: {
  dados: unknown;
  confirmado: boolean;
}): Promise<Resultado<ResultadoBloqueio>> {
  return executarAdmin(z.object({ dados: zNovoBloqueio, confirmado: z.boolean() }), entrada, ({ dados, confirmado }) =>
    criarBloqueio({ ...dados, motivo: dados.motivo || undefined }, confirmado),
  );
}

export async function removerBloqueioAction(id: string): Promise<Resultado<void>> {
  return executarAdmin(zId, id, db.removerBloqueio);
}

/* ------------------------------ Clientes fixos ------------------------------ */

export interface DadosFixos {
  hoje: string;
  fixos: ClienteFixo[];
  /** Liberações de hoje em diante. */
  excecoes: FixoExcecao[];
  /** Créditos do plano ativo de cada fixo (por id do fixo). */
  creditosPorFixo: Record<string, number>;
  /** Horários da grade para cada dia da semana (índice 0 = domingo). */
  horariosPorDia: string[][];
}

export async function dadosFixosAction(): Promise<Resultado<DadosFixos>> {
  return executarAdmin(semEntrada, undefined, async () => {
    const hoje = hojeNaBarbearia();
    const [fixos, excecoes, horariosPorDia] = await Promise.all([
      db.listarClientesFixos(),
      db.listarExcecoesFixos({ de: hoje, ate: '9999-12-31' }),
      Promise.all(Array.from({ length: 7 }, (_, dia) => horariosDaGrade(proximaOcorrenciaFixo({ diaSemana: dia }, hoje)))),
    ]);
    const creditosPorFixo: Record<string, number> = {};
    await Promise.all(
      fixos.map(async (f) => {
        if (!f.whatsapp) return;
        const a = await db.getAssinaturaAtivaPorWhatsapp(f.whatsapp);
        if (a) creditosPorFixo[f.id] = a.creditosRestantes;
      }),
    );
    return { hoje, fixos, excecoes, creditosPorFixo, horariosPorDia };
  });
}

export async function salvarClienteFixoAction(entrada: unknown): Promise<Resultado<ClienteFixo>> {
  return executarAdmin(
    z.object({
      nome: zNome,
      whatsapp: z.union([zWhatsapp, z.literal('')]).optional(),
      diaSemana: z.number().int().min(0).max(6),
      hora: zHora,
      servicos: z.array(zServicoBase).max(3),
    }),
    entrada,
    async (dados) => {
      const whatsapp = dados.whatsapp ? normalizarWhatsapp(dados.whatsapp) : undefined;
      const assinatura = whatsapp ? await db.getAssinaturaAtivaPorWhatsapp(whatsapp) : undefined;
      return db.salvarClienteFixo({
        nome: dados.nome,
        whatsapp,
        assinaturaId: assinatura?.id,
        diaSemana: dados.diaSemana,
        hora: dados.hora,
        servicos: dados.servicos,
        ativo: true,
      });
    },
  );
}

export async function removerClienteFixoAction(id: string): Promise<Resultado<void>> {
  return executarAdmin(zId, id, db.removerClienteFixo);
}

export async function removerExcecaoFixoAction(id: string): Promise<Resultado<void>> {
  return executarAdmin(zId, id, db.removerExcecaoFixo);
}

/* ------------------------------ Planos / assinaturas / configurações ------------------------------ */

export interface DadosPlanosAdmin {
  assinaturas: Assinatura[];
  planos: Plano[];
  servicos: ServicoAvulso[];
  pixChave: string;
  whatsappOficial: string;
}

export async function dadosPlanosAction(): Promise<Resultado<DadosPlanosAdmin>> {
  return executarAdmin(semEntrada, undefined, async () => {
    const [assinaturas, planos, servicos, pixChave, whatsappOficial] = await Promise.all([
      db.listarAssinaturas(),
      db.listarPlanos(),
      db.listarServicos(),
      db.getChavePix(),
      db.getWhatsappOficial(),
    ]);
    return { assinaturas, planos, servicos, pixChave, whatsappOficial };
  });
}

export async function aprovarAssinaturaAction(id: string): Promise<Resultado<Assinatura>> {
  return executarAdmin(zId, id, (i) => db.aprovarAssinatura(i));
}

export async function recusarAssinaturaAction(id: string): Promise<Resultado<Assinatura>> {
  return executarAdmin(zId, id, db.recusarAssinatura);
}

export async function renovarAssinaturaAction(id: string): Promise<Resultado<Assinatura>> {
  return executarAdmin(zId, id, (i) => db.renovarAssinatura(i));
}

export async function cancelarAssinaturaAction(id: string): Promise<Resultado<Assinatura>> {
  return executarAdmin(zId, id, db.cancelarAssinatura);
}

const zCentavos = z.number().int().min(0).max(10_000_000);

export async function salvarConfiguracoesAction(entrada: unknown): Promise<Resultado<void>> {
  return executarAdmin(
    z.object({
      pixChave: z.string().trim().min(1, 'Informe uma chave Pix válida.').max(77, 'Chave Pix muito longa.'),
      whatsappOficial: z.string().regex(/^55\d{10,11}$/, 'WhatsApp oficial inválido (DDD + número).'),
      precosPlanos: z.record(zPlanoId, zCentavos.min(1, 'Preço de plano inválido.')),
      precosServicos: z.record(z.string().max(64), zCentavos),
    }),
    entrada,
    async (dados) => {
      await db.salvarConfiguracoes({ pixChave: dados.pixChave, whatsappOficial: dados.whatsappOficial });
      for (const [id, preco] of Object.entries(dados.precosPlanos)) await db.salvarPrecoPlano(zPlanoId.parse(id), preco);
      for (const [id, preco] of Object.entries(dados.precosServicos)) await db.atualizarPrecoServico(id, preco);
    },
  );
}
