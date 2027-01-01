'use server';

/**
 * Server Actions do painel /admin. TODA action confere a sessão (cookie
 * httpOnly) antes de ler ou gravar — Server Actions são endpoints públicos.
 */
import { updateTag } from 'next/cache';
import { z } from 'zod';
import { adminAutenticado } from '@/lib/auth';
import type { Turno } from '@/lib/config';
import { diaDaSemana, hojeNaBarbearia, proximaOcorrenciaFixo } from '@/lib/datetime';
import { normalizarWhatsapp } from '@/lib/phone';
import {
  cancelarAgendamento,
  concluirAgendamento,
  confirmarPagamentoAgendamento,
  confirmarPagamentoPlano,
  consultarAssinante,
  cotarAgendamento,
  criarBloqueio,
  editarAgendamento,
  encaixar,
  excluirAgendamento,
  horariosDaGrade,
  horariosParaEncaixe,
  linhaDoTempoAdmin,
  marcarFalta,
  recusarPagamentoAgendamento,
  type InfoAssinante,
  type ItemLinhaTempo,
  type ResultadoBloqueio,
} from '@/services/agenda';
import { TAG_CONFIGURACOES } from '@/services/marca';
import * as db from '@/services/storage';
import { criarClienteVip, definirVipAtivo, listarClientesVip, removerClienteVip, trocarCodigoVip } from '@/services/vip';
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
  Resultado,
  ServicoAvulso,
} from '@/types/models';
import type { ResultadoPreco } from '@/utils/pricing';
import {
  executarAction,
  zCentavos,
  zDadosAgendamento,
  zData,
  zHora,
  zId,
  zNome,
  zPlanoId,
  zServicoBase,
  zServicos,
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

export interface Pendencias {
  /** Assinaturas aguardando confirmação do Pix. */
  assinaturas: number;
  /** Agendamentos avulsos aguardando confirmação do Pix. */
  pagamentos: number;
}

export async function contarPendentesAction(): Promise<Resultado<Pendencias>> {
  return executarAdmin(semEntrada, undefined, async () => {
    const [assinaturas, pagamentos] = await Promise.all([
      db.contarAssinaturasPendentes(),
      db.contarPagamentosPendentes(),
    ]);
    return { assinaturas, pagamentos };
  });
}

/** Catálogo completo de serviços (ativos e inativos) para os seletores do painel. */
export async function catalogoAdminAction(): Promise<Resultado<ServicoAvulso[]>> {
  return executarAdmin(semEntrada, undefined, () => db.listarServicos());
}

/* ------------------------------ Agenda ------------------------------ */

export interface DadosAgendaDia {
  linha: ItemLinhaTempo[];
  doDia: Agendamento[];
  /** Todos os agendamentos aguardando Pix (qualquer data), mais antigos primeiro. */
  aguardandoPix: Agendamento[];
  /** Assinaturas citadas nos agendamentos exibidos. */
  assinaturas: Record<string, Pick<Assinatura, 'planoId' | 'creditosRestantes'>>;
  planos: Plano[];
  turnos: Turno[];
  catalogo: ServicoAvulso[];
}

export async function agendaDoDiaAction(data: string): Promise<Resultado<DadosAgendaDia>> {
  return executarAdmin(zData, data, async (d) => {
    // A linha do tempo expira as reservas vencidas antes de ler.
    const linha = await linhaDoTempoAdmin(d);
    const [doDia, aguardandoPix, planos, config, catalogo] = await Promise.all([
      db.listarAgendamentos({ data: d }),
      db.listarAgendamentos({ status: ['PENDENTE_PAGAMENTO'] }),
      db.listarPlanos(),
      db.getConfiguracoes(),
      db.listarServicos(),
    ]);
    const ids = [
      ...new Set([...doDia, ...aguardandoPix].map((a) => a.assinaturaId).filter((x): x is string => !!x)),
    ];
    const lista = await Promise.all(ids.map((id) => db.getAssinatura(id)));
    const assinaturas: DadosAgendaDia['assinaturas'] = {};
    for (const a of lista) if (a) assinaturas[a.id] = { planoId: a.planoId, creditosRestantes: a.creditosRestantes };
    return { linha, doDia, aguardandoPix, assinaturas, planos, turnos: config.turnos, catalogo };
  });
}

export interface PreviaEncaixe {
  assinante: InfoAssinante | null;
  cotacao: ResultadoPreco | null;
  horarios: string[];
}

/** Assinante, preço e horários livres para o encaixe ou para a edição (`ignorarId`). */
export async function previaEncaixeAction(entrada: {
  data: string;
  whatsapp: string;
  servicos: string[];
  ignorarId?: string;
}): Promise<Resultado<PreviaEncaixe>> {
  return executarAdmin(
    z.object({
      data: zData,
      whatsapp: z.string().max(30),
      servicos: z.array(zServicoBase).max(10),
      ignorarId: zId.optional(),
    }),
    entrada,
    async ({ data, whatsapp, servicos, ignorarId }) => {
      const telefoneOk = zWhatsapp.safeParse(whatsapp).success;
      const [assinante, cotacao, horarios] = await Promise.all([
        telefoneOk ? consultarAssinante(whatsapp) : null,
        telefoneOk && servicos.length ? cotarAgendamento(whatsapp, servicos, data, ignorarId) : null,
        servicos.length ? horariosParaEncaixe(data, servicos, ignorarId) : [],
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

/** "Confirmar Pagamento": efetiva o horário e dispara a notificação. */
export async function confirmarPagamentoAction(id: string): Promise<Resultado<Agendamento>> {
  return executarAdmin(zId, id, confirmarPagamentoAgendamento);
}

/** "Recusar/Cancelar" um agendamento aguardando Pix (libera o horário). */
export async function recusarPagamentoAction(id: string): Promise<Resultado<Agendamento>> {
  return executarAdmin(zId, id, recusarPagamentoAgendamento);
}

const zStatusAgendamento = z.enum(['PENDENTE_PAGAMENTO', 'EXPIRADO', 'AGENDADO', 'CONCLUIDO', 'CANCELADO', 'FALTOU']);

export async function editarAgendamentoAction(entrada: unknown): Promise<Resultado<Agendamento>> {
  return executarAdmin(
    z.object({
      id: zId,
      data: zData,
      hora: zHora,
      nome: zNome,
      whatsapp: zWhatsapp,
      servicos: zServicos,
      status: zStatusAgendamento,
      valorCentavos: zCentavos.optional(),
    }),
    entrada,
    ({ id, ...edicao }) => editarAgendamento(id, edicao),
  );
}

export async function excluirAgendamentoAction(id: string): Promise<Resultado<Agendamento>> {
  return executarAdmin(zId, id, excluirAgendamento);
}

export async function liberarFixoNaDataAction(entrada: { clienteFixoId: string; data: string }): Promise<Resultado<FixoExcecao>> {
  return executarAdmin(z.object({ clienteFixoId: zId, data: zData }), entrada, ({ clienteFixoId, data }) =>
    db.liberarFixoNaData(clienteFixoId, data),
  );
}

/* ------------------------------ Horários / bloqueios / extras ------------------------------ */

export interface DadosHorarios {
  turnos: Turno[];
  /** Aberto pela grade padrão neste dia da semana. */
  aberto: boolean;
  bloqueios: Bloqueio[];
  /** Horários do dia (grade + extras). */
  horarios: string[];
  /** Horários extras abertos nesta data. */
  extras: HorarioExtra[];
}

export async function dadosHorariosAction(data: string): Promise<Resultado<DadosHorarios>> {
  return executarAdmin(zData, data, async (d) => {
    const [config, bloqueios, horarios, extras] = await Promise.all([
      db.getConfiguracoes(),
      db.listarBloqueios(d),
      horariosDaGrade(d),
      db.listarHorariosExtras(d),
    ]);
    return { turnos: config.turnos, aberto: !!config.grade[diaDaSemana(d)]?.aberto, bloqueios, horarios, extras };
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

/** Abre um horário só nesta data (ex.: sábado 07:30). */
export async function salvarHorarioExtraAction(entrada: { data: string; hora: string }): Promise<Resultado<HorarioExtra>> {
  return executarAdmin(z.object({ data: zData, hora: zHora }), entrada, ({ data, hora }) => db.salvarHorarioExtra(data, hora));
}

export async function removerHorarioExtraAction(id: string): Promise<Resultado<void>> {
  return executarAdmin(zId, id, db.removerHorarioExtra);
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
  catalogo: ServicoAvulso[];
}

export async function dadosFixosAction(): Promise<Resultado<DadosFixos>> {
  return executarAdmin(semEntrada, undefined, async () => {
    const hoje = hojeNaBarbearia();
    const [fixos, excecoes, horariosPorDia, catalogo] = await Promise.all([
      db.listarClientesFixos(),
      db.listarExcecoesFixos({ de: hoje, ate: '9999-12-31' }),
      Promise.all(
        Array.from({ length: 7 }, (_, dia) => horariosDaGrade(proximaOcorrenciaFixo({ diaSemana: dia }, hoje), false)),
      ),
      db.listarServicos(),
    ]);
    const creditosPorFixo: Record<string, number> = {};
    await Promise.all(
      fixos.map(async (f) => {
        if (!f.whatsapp) return;
        const a = await db.getAssinaturaAtivaPorWhatsapp(f.whatsapp);
        if (a) creditosPorFixo[f.id] = a.creditosRestantes;
      }),
    );
    return { hoje, fixos, excecoes, creditosPorFixo, horariosPorDia, catalogo };
  });
}

export async function salvarClienteFixoAction(entrada: unknown): Promise<Resultado<ClienteFixo>> {
  return executarAdmin(
    z.object({
      id: zId.optional(),
      nome: zNome,
      whatsapp: z.union([zWhatsapp, z.literal('')]).optional(),
      diaSemana: z.number().int().min(0).max(6),
      hora: zHora,
      servicos: z.array(zServicoBase).max(10),
    }),
    entrada,
    async (dados) => {
      const whatsapp = dados.whatsapp ? normalizarWhatsapp(dados.whatsapp) : undefined;
      const assinatura = whatsapp ? await db.getAssinaturaAtivaPorWhatsapp(whatsapp) : undefined;
      return db.salvarClienteFixo({
        id: dados.id,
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

/* ------------------------------ Clientes VIP ------------------------------ */

export async function listarVipsAction(): Promise<Resultado<ClienteVip[]>> {
  return executarAdmin(semEntrada, undefined, listarClientesVip);
}

export async function criarVipAction(entrada: unknown): Promise<Resultado<ClienteVip>> {
  return executarAdmin(
    z.object({ nome: zNome, whatsapp: zWhatsapp, observacao: z.string().max(200).optional() }),
    entrada,
    criarClienteVip,
  );
}

export async function definirVipAtivoAction(entrada: unknown): Promise<Resultado<ClienteVip>> {
  return executarAdmin(z.object({ id: zId, ativo: z.boolean() }), entrada, ({ id, ativo }) => definirVipAtivo(id, ativo));
}

export async function trocarCodigoVipAction(id: string): Promise<Resultado<ClienteVip>> {
  return executarAdmin(zId, id, trocarCodigoVip);
}

export async function removerVipAction(id: string): Promise<Resultado<void>> {
  return executarAdmin(zId, id, removerClienteVip);
}

/* ------------------------------ Planos / assinaturas ------------------------------ */

export interface DadosPlanosAdmin {
  assinaturas: Assinatura[];
  /** Todos (ativos e inativos). */
  planos: Plano[];
  servicos: ServicoAvulso[];
}

export async function dadosPlanosAction(): Promise<Resultado<DadosPlanosAdmin>> {
  return executarAdmin(semEntrada, undefined, async () => {
    const [assinaturas, planos, servicos] = await Promise.all([
      db.listarAssinaturas(),
      db.listarPlanos(),
      db.listarServicos(),
    ]);
    return { assinaturas, planos, servicos };
  });
}

/** "Confirmar Pagamento" do plano: ATIVA + créditos por 30 dias + notificação. */
export async function aprovarAssinaturaAction(id: string): Promise<Resultado<Assinatura>> {
  return executarAdmin(zId, id, (i) => confirmarPagamentoPlano(i));
}

export async function recusarAssinaturaAction(id: string): Promise<Resultado<Assinatura>> {
  return executarAdmin(zId, id, db.recusarAssinatura);
}

export async function gerarCodigoAssinaturaAction(id: string): Promise<Resultado<Assinatura>> {
  return executarAdmin(zId, id, (i) => db.gerarCodigoAssinatura(i));
}

export async function renovarAssinaturaAction(id: string): Promise<Resultado<Assinatura>> {
  return executarAdmin(zId, id, (i) => db.renovarAssinatura(i));
}

export async function cancelarAssinaturaAction(id: string): Promise<Resultado<Assinatura>> {
  return executarAdmin(zId, id, db.cancelarAssinatura);
}

export async function ajustarCreditosAction(entrada: { id: string; saldo: number }): Promise<Resultado<Assinatura>> {
  return executarAdmin(z.object({ id: zId, saldo: z.number().int().min(0).max(99) }), entrada, ({ id, saldo }) =>
    db.ajustarCreditos(id, saldo),
  );
}

export async function salvarPlanoAction(entrada: unknown): Promise<Resultado<Plano>> {
  return executarAdmin(
    z.object({
      id: zPlanoId.optional(),
      nome: z.string().trim().min(2, 'Informe o nome do plano').max(40),
      descricao: z.string().trim().max(200).optional(),
      precoCentavos: zCentavos.min(1, 'Preço do plano inválido'),
      creditosPorCiclo: z.number().int().min(1).max(60),
      servicos: z.array(zServicoBase).min(1, 'Escolha ao menos um serviço incluso').max(10),
      cor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Cor inválida'),
      ativo: z.boolean(),
    }),
    entrada,
    (dados) => db.salvarPlano(dados),
  );
}

/* ------------------------------ Ajustes (configurações gerais) ------------------------------ */

export interface DadosAjustes {
  config: Configuracoes;
  nomeBarbearia: string;
  whatsappOficial: string;
  pixChave: string;
  servicos: ServicoAvulso[];
}

export async function dadosAjustesAction(): Promise<Resultado<DadosAjustes>> {
  return executarAdmin(semEntrada, undefined, async () => {
    const [config, nomeBarbearia, whatsappOficial, pixChave, servicos] = await Promise.all([
      db.getConfiguracoes(),
      db.getNomeBarbearia(),
      db.getWhatsappOficial(),
      db.getChavePix(),
      db.listarServicos(),
    ]);
    return { config, nomeBarbearia, whatsappOficial, pixChave, servicos };
  });
}

/** Nome, WhatsApp, chave Pix, prazo do Pix e antecedência mínima. */
export async function salvarGeralAction(entrada: unknown): Promise<Resultado<void>> {
  return executarAdmin(
    z.object({
      nomeBarbearia: z.string().trim().min(2, 'Informe o nome da barbearia').max(60),
      pixChave: z.string().trim().min(1, 'Informe uma chave Pix válida.').max(77, 'Chave Pix muito longa.'),
      whatsappOficial: z.string().regex(/^55\d{10,11}$/, 'WhatsApp oficial inválido (DDD + número).'),
      reservaPagamentoMin: z.number().int().min(5, 'Prazo mínimo de 5 minutos').max(1440),
      antecedenciaMinimaMin: z.number().int().min(0).max(10080),
    }),
    entrada,
    async (dados) => {
      await db.salvarConfiguracoes(dados);
      updateTag(TAG_CONFIGURACOES);
    },
  );
}

const zGradeDia = z.object({
  aberto: z.boolean(),
  abertura: zHora,
  fechamento: zHora,
  intervaloInicio: zHora.optional(),
  intervaloFim: zHora.optional(),
});

/** Dias de funcionamento, expediente, almoço, intervalo da grade e turnos. */
export async function salvarGradeAction(entrada: unknown): Promise<Resultado<void>> {
  return executarAdmin(
    z.object({
      grade: z.tuple([zGradeDia, zGradeDia, zGradeDia, zGradeDia, zGradeDia, zGradeDia, zGradeDia]),
      duracaoSlotMin: z.number().int().min(10).max(240),
      turnos: z
        .array(
          z.object({
            id: z.enum(['MANHA', 'TARDE', 'NOITE']),
            nome: z.string().trim().min(1).max(20),
            inicio: zHora,
            fim: zHora,
          }),
        )
        .length(3),
    }),
    entrada,
    async (dados) => {
      await db.salvarConfiguracoes(dados);
    },
  );
}

export async function salvarServicoAction(entrada: unknown): Promise<Resultado<ServicoAvulso>> {
  return executarAdmin(
    z.object({
      id: zId.optional(),
      nome: z.string().trim().min(2, 'Informe o nome do serviço').max(40),
      descricao: z.string().trim().max(200).optional(),
      precoCentavos: zCentavos,
      duracaoMin: z.number().int().min(5).max(480),
      ativo: z.boolean(),
      combo: z.array(zServicoBase).max(10).optional(),
    }),
    entrada,
    (dados) => db.salvarServicoAdmin(dados),
  );
}
