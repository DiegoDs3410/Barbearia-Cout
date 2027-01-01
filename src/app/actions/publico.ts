'use server';

/**
 * Server Actions públicas (site do cliente). Tudo é validado e recalculado
 * aqui: o navegador nunca decide preço, crédito ou disponibilidade.
 */
import { z } from 'zod';
import type { SessaoCliente } from '@/lib/sessao-cliente';
import { lerSessaoCliente } from '@/lib/sessao-cliente-servidor';
import type { Turno } from '@/lib/config';
import {
  agendar,
  consultarAssinante,
  contratarPlano,
  cotarAgendamento,
  disponibilidadePublica,
  duracaoReservada,
  type AcessoPlano,
  type DiaDisponivel,
  type InfoAssinante,
  type ReservaAgendamento,
} from '@/services/agenda';
import * as db from '@/services/storage';
import type { Plano, PlanoId, Resultado, ServicoAvulso } from '@/types/models';
import type { ResultadoPreco } from '@/utils/pricing';
import { executarAction, zDadosAgendamento, zData, zNome, zPlanoId, zServicos, zWhatsapp } from './comum';

export interface DadosPublicos {
  /** Nome da barbearia (editável no /admin). */
  nome: string;
  /** Apenas os ativos. */
  planos: Plano[];
  /** Apenas os ativos. */
  servicos: ServicoAvulso[];
  turnos: Turno[];
  duracaoSlotMin: number;
  /** Minutos que um avulso segura o horário aguardando o Pix. */
  reservaPagamentoMin: number;
  /** Dígitos com DDI. */
  whatsappOficial: string;
}

/** Catálogo público: planos, serviços, turnos e WhatsApp oficial. */
export async function carregarDadosPublicos(): Promise<Resultado<DadosPublicos>> {
  return executarAction(z.undefined(), undefined, async () => {
    const [planos, servicos, config, whatsappOficial, nome] = await Promise.all([
      db.listarPlanosAtivos(),
      db.listarServicos(),
      db.getConfiguracoes(),
      db.getWhatsappOficial(),
      db.getNomeBarbearia(),
    ]);
    return {
      nome,
      planos,
      servicos: servicos.filter((s) => s.ativo),
      turnos: config.turnos,
      duracaoSlotMin: config.duracaoSlotMin,
      reservaPagamentoMin: config.reservaPagamentoMin,
      whatsappOficial,
    };
  });
}

/** Reconhece o assinante pelo WhatsApp (plano, créditos e vencimento). */
export async function consultarAssinanteAction(whatsapp: string): Promise<Resultado<InfoAssinante | null>> {
  const sessao = await lerSessaoCliente();
  return executarAction(zWhatsapp, sessao?.whatsapp ?? whatsapp, (w) => consultarAssinante(w, acessoDoLogin(sessao)));
}

/** O plano só vale no site para quem digitou o código do plano (assinaturas novas). */
function acessoDoLogin(sessao: SessaoCliente | null): AcessoPlano {
  return { assinaturaIdDoLogin: sessao?.assinaturaId };
}

export interface Cotacao {
  preco: ResultadoPreco;
  duracaoMin: number;
}

/**
 * Preço (com reconhecimento de assinante) e duração reservada para os serviços.
 * Com `data`, aplica a trava semanal do plano.
 */
export async function cotarAction(entrada: {
  whatsapp: string;
  servicos: string[];
  data?: string;
}): Promise<Resultado<Cotacao>> {
  const sessao = await lerSessaoCliente();
  return executarAction(
    z.object({ whatsapp: zWhatsapp, servicos: zServicos, data: zData.optional() }),
    sessao ? { ...entrada, whatsapp: sessao.whatsapp } : entrada,
    async ({ whatsapp, servicos, data }) => {
      await db.validarServicosAtivos(servicos);
      const [preco, duracaoMin] = await Promise.all([
        cotarAgendamento(whatsapp, servicos, data, undefined, acessoDoLogin(sessao)),
        duracaoReservada(servicos),
      ]);
      return { preco, duracaoMin };
    },
  );
}

/** Horários livres dos próximos dias para os serviços escolhidos (sem expor nomes/ids). */
export async function disponibilidadeAction(entrada: { servicos: string[]; dias: number }): Promise<Resultado<DiaDisponivel[]>> {
  return executarAction(
    z.object({ servicos: zServicos, dias: z.number().int().min(1).max(60) }),
    entrada,
    ({ servicos, dias }) => disponibilidadePublica(servicos, dias),
  );
}

/**
 * Cria o agendamento (revalida disponibilidade, preço e limite semanal no
 * servidor). Avulso volta com o Pix e fica aguardando a confirmação do barbeiro.
 */
export async function agendarAction(entrada: unknown): Promise<Resultado<ReservaAgendamento>> {
  const sessao = await lerSessaoCliente();
  return executarAction(zDadosAgendamento, await comDadosDoLogin(entrada), (dados) =>
    agendar({ ...dados, acessoPlano: acessoDoLogin(sessao) }),
  );
}

/** Com login, nome e WhatsApp vêm da sessão (o navegador não escolhe em nome de quem agenda). */
async function comDadosDoLogin(entrada: unknown): Promise<unknown> {
  const sessao = await lerSessaoCliente();
  if (!sessao || typeof entrada !== 'object' || entrada === null) return entrada;
  return { ...entrada, nome: sessao.nome, whatsapp: sessao.whatsapp };
}

export interface ContratacaoPublica {
  planoId: PlanoId;
  valorCentavos: number;
  pixPayload: string;
  linkComprovante: string;
}

/** "Assinar Plano": cria a assinatura PENDENTE e devolve o Pix + link do comprovante. */
export async function contratarPlanoAction(entrada: {
  nome: string;
  whatsapp: string;
  planoId: string;
}): Promise<Resultado<ContratacaoPublica>> {
  return executarAction(
    z.object({ nome: zNome, whatsapp: zWhatsapp, planoId: zPlanoId }),
    await comDadosDoLogin(entrada),
    async (dados) => {
      const r = await contratarPlano(dados);
      return {
        planoId: r.assinatura.planoId,
        valorCentavos: r.assinatura.valorCentavos,
        pixPayload: r.pixPayload,
        linkComprovante: r.linkComprovante,
      };
    },
  );
}
