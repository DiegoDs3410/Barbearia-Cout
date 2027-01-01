/**
 * Notificações automáticas — SOMENTE SERVIDOR.
 *
 * Disparada sempre que um pagamento é confirmado (agendamento avulso ou plano).
 * Desacoplada do resto: o envio nunca desfaz nem atrasa a confirmação — erros
 * são só registrados no log.
 *
 * Provedor escolhido por variável de ambiente (ver .env.example):
 *   WHATSAPP_PROVIDER=none       → padrão: só registra no log do servidor
 *   WHATSAPP_PROVIDER=cloud_api  → WhatsApp Cloud API (Meta)
 *       WHATSAPP_CLOUD_TOKEN, WHATSAPP_CLOUD_PHONE_NUMBER_ID
 *       (opcional) WHATSAPP_CLOUD_API_VERSION, NOTIFICACAO_WHATSAPP_DESTINO
 *   WHATSAPP_PROVIDER=webhook    → POST JSON para uma URL sua (Z-API, n8n, Make…)
 *       NOTIFICACAO_WEBHOOK_URL, (opcional) NOTIFICACAO_WEBHOOK_SECRET
 *
 * Por padrão a mensagem vai para o WhatsApp oficial da barbearia (salvo no /admin).
 */
import 'server-only';
import { formatarDataExtenso } from '@/lib/datetime';
import { formatarBRL } from '@/lib/money';
import { formatarWhatsapp } from '@/lib/phone';
import { descreverServicos } from '@/lib/plans';
import type { Agendamento, Assinatura, Plano, ServicoAvulso } from '@/types/models';

export interface MensagemNotificacao {
  /** Dígitos com DDI. */
  para: string;
  texto: string;
}

export interface Notificador {
  readonly nome: string;
  enviar(mensagem: MensagemNotificacao): Promise<void>;
}

export type EventoPagamento =
  | { tipo: 'PAGAMENTO_AGENDAMENTO_CONFIRMADO'; agendamento: Agendamento; catalogo?: ServicoAvulso[] }
  | { tipo: 'PAGAMENTO_PLANO_CONFIRMADO'; assinatura: Assinatura; plano: Plano };

const TIMEOUT_MS = 5_000;

/* ------------------------------ provedores ------------------------------ */

const notificadorLog: Notificador = {
  nome: 'none',
  async enviar(m) {
    console.info(`[notificacao] (sem provedor) para ${m.para}:\n${m.texto}`);
  },
};

function notificadorCloudApi(token: string, phoneNumberId: string, versao: string): Notificador {
  return {
    nome: 'cloud_api',
    async enviar(m) {
      const r = await fetch(`https://graph.facebook.com/${versao}/${phoneNumberId}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ messaging_product: 'whatsapp', to: m.para, type: 'text', text: { body: m.texto } }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!r.ok) throw new Error(`WhatsApp Cloud API respondeu ${r.status}`);
    },
  };
}

function notificadorWebhook(url: string, segredo?: string): Notificador {
  return {
    nome: 'webhook',
    async enviar(m) {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(segredo ? { 'X-Notificacao-Secret': segredo } : {}) },
        body: JSON.stringify({ telefone: m.para, mensagem: m.texto }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!r.ok) throw new Error(`Webhook de notificação respondeu ${r.status}`);
    },
  };
}

/** Escolhe o provedor pelas variáveis de ambiente (configuração incompleta → só log). */
export function notificadorDoAmbiente(env: Record<string, string | undefined> = process.env): Notificador {
  const provedor = (env.WHATSAPP_PROVIDER ?? 'none').trim().toLowerCase();
  if (provedor === 'cloud_api' && env.WHATSAPP_CLOUD_TOKEN && env.WHATSAPP_CLOUD_PHONE_NUMBER_ID) {
    return notificadorCloudApi(
      env.WHATSAPP_CLOUD_TOKEN,
      env.WHATSAPP_CLOUD_PHONE_NUMBER_ID,
      env.WHATSAPP_CLOUD_API_VERSION || 'v21.0',
    );
  }
  if (provedor === 'webhook' && env.NOTIFICACAO_WEBHOOK_URL) {
    return notificadorWebhook(env.NOTIFICACAO_WEBHOOK_URL, env.NOTIFICACAO_WEBHOOK_SECRET);
  }
  if (provedor !== 'none') console.warn(`[notificacao] provedor "${provedor}" sem configuração completa — usando só o log`);
  return notificadorLog;
}

let atual: Notificador | null = null;

/** Injeta outro notificador (testes). `null` volta ao do ambiente. */
export function setNotificador(n: Notificador | null): void {
  atual = n;
}

function notificador(): Notificador {
  return (atual ??= notificadorDoAmbiente());
}

/* ------------------------------ mensagens ------------------------------ */

export function textoDoEvento(evento: EventoPagamento, nomeBarbearia: string): string {
  if (evento.tipo === 'PAGAMENTO_AGENDAMENTO_CONFIRMADO') {
    const a = evento.agendamento;
    const titulo = a.formaPagamento === 'DINHEIRO' ? 'Agendamento confirmado (paga em dinheiro)' : 'Pagamento confirmado';
    return (
      `✅ ${titulo} — ${nomeBarbearia}\n` +
      `Cliente: ${a.nome} (${formatarWhatsapp(a.whatsapp)})\n` +
      `Horário: ${formatarDataExtenso(a.data)} às ${a.hora}\n` +
      `Serviços: ${descreverServicos(a.servicos, evento.catalogo)}\n` +
      `Valor: ${formatarBRL(a.valorCentavos)}`
    );
  }
  const { assinatura: s, plano } = evento;
  return (
    `✅ Plano ativado — ${nomeBarbearia}\n` +
    `Cliente: ${s.nome} (${formatarWhatsapp(s.whatsapp)})\n` +
    `Plano: ${plano.nome} · ${plano.creditosPorCiclo} créditos\n` +
    `Valor: ${formatarBRL(s.valorCentavos)}`
  );
}

/**
 * Avisa o barbeiro (WhatsApp oficial ou NOTIFICACAO_WHATSAPP_DESTINO) que um
 * pagamento foi confirmado. Nunca lança.
 */
export async function notificarPagamentoConfirmado(
  evento: EventoPagamento,
  destino: { whatsappOficial: string; nomeBarbearia: string },
): Promise<void> {
  const para = (process.env.NOTIFICACAO_WHATSAPP_DESTINO || destino.whatsappOficial).replace(/\D/g, '');
  const n = notificador();
  try {
    await n.enviar({ para, texto: textoDoEvento(evento, destino.nomeBarbearia) });
  } catch (e) {
    console.error(`[notificacao] falha ao enviar via ${n.nome}:`, e);
  }
}
