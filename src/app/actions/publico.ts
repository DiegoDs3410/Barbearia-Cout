'use server';

/**
 * Server Actions públicas (site do cliente). Tudo é validado e recalculado
 * aqui: o navegador nunca decide preço, crédito ou disponibilidade.
 */
import { z } from 'zod';
import type { Turno } from '@/lib/config';
import {
  agendar,
  consultarAssinante,
  contratarPlano,
  cotarAgendamento,
  disponibilidadePublica,
  slotsDoAtendimento,
  type DiaDisponivel,
  type InfoAssinante,
} from '@/services/agenda';
import * as db from '@/services/storage';
import type { Agendamento, Plano, PlanoId, Resultado, ServicoAvulso } from '@/types/models';
import type { ResultadoPreco } from '@/utils/pricing';
import { executarAction, zDadosAgendamento, zNome, zPlanoId, zServicos, zWhatsapp } from './comum';

export interface DadosPublicos {
  planos: Plano[];
  /** Apenas os ativos. */
  servicos: ServicoAvulso[];
  turnos: Turno[];
  duracaoSlotMin: number;
  /** Dígitos com DDI. */
  whatsappOficial: string;
}

/** Catálogo público: planos, serviços, turnos e WhatsApp oficial. */
export async function carregarDadosPublicos(): Promise<Resultado<DadosPublicos>> {
  return executarAction(z.undefined(), undefined, async () => {
    const [planos, servicos, config, whatsappOficial] = await Promise.all([
      db.listarPlanos(),
      db.listarServicos(),
      db.getConfiguracoes(),
      db.getWhatsappOficial(),
    ]);
    return {
      planos,
      servicos: servicos.filter((s) => s.ativo),
      turnos: config.turnos,
      duracaoSlotMin: config.duracaoSlotMin,
      whatsappOficial,
    };
  });
}

/** Reconhece o assinante pelo WhatsApp (plano, créditos e vencimento). */
export async function consultarAssinanteAction(whatsapp: string): Promise<Resultado<InfoAssinante | null>> {
  return executarAction(zWhatsapp, whatsapp, (w) => consultarAssinante(w));
}

export interface Cotacao {
  preco: ResultadoPreco;
  duracaoMin: number;
}

/** Preço (com reconhecimento de assinante) e duração reservada para os serviços. */
export async function cotarAction(entrada: { whatsapp: string; servicos: string[] }): Promise<Resultado<Cotacao>> {
  return executarAction(z.object({ whatsapp: zWhatsapp, servicos: zServicos }), entrada, async ({ whatsapp, servicos }) => {
    const [preco, qtdSlots, config] = await Promise.all([
      cotarAgendamento(whatsapp, servicos),
      slotsDoAtendimento(servicos),
      db.getConfiguracoes(),
    ]);
    return { preco, duracaoMin: qtdSlots * config.duracaoSlotMin };
  });
}

/** Horários livres dos próximos dias para os serviços escolhidos (sem expor nomes/ids). */
export async function disponibilidadeAction(entrada: { servicos: string[]; dias: number }): Promise<Resultado<DiaDisponivel[]>> {
  return executarAction(
    z.object({ servicos: zServicos, dias: z.number().int().min(1).max(60) }),
    entrada,
    ({ servicos, dias }) => disponibilidadePublica(servicos, dias),
  );
}

/** Cria o agendamento (revalida disponibilidade e preço no servidor). */
export async function agendarAction(entrada: unknown): Promise<Resultado<Agendamento>> {
  return executarAction(zDadosAgendamento, entrada, (dados) => agendar(dados));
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
    entrada,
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
