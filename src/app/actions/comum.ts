/**
 * Utilitários das Server Actions (SOMENTE SERVIDOR): esquemas zod e
 * conversão de exceções em Resultado — em produção o Next esconde a
 * mensagem de erros lançados, então devolvemos o texto explicitamente.
 */
import { z } from 'zod';
import { whatsappValido } from '@/lib/phone';
import type { Resultado } from '@/types/models';

export const zData = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida');
export const zHora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Horário inválido');
/** Código de serviço/plano (validado de novo contra o catálogo no servidor). */
const zCodigo = z.string().regex(/^[A-Z0-9_]{2,30}$/, 'Código inválido');
export const zServicoBase = zCodigo;
export const zServicos = z.array(zServicoBase).min(1, 'Escolha ao menos um serviço').max(10);
export const zPlanoId = zCodigo;
export const zCentavos = z.number().int().min(0).max(10_000_000);
export const zId = z.string().min(1).max(64);
export const zNome = z.string().trim().min(2, 'Informe o nome').max(80, 'Nome muito longo');
export const zWhatsapp = z
  .string()
  .max(30)
  .refine((v) => whatsappValido(v), 'Informe um WhatsApp válido com DDD');

export const zFormaPagamento = z.enum(['PIX', 'DINHEIRO']);

export const zDadosAgendamento = z.object({
  data: zData,
  hora: zHora,
  nome: zNome,
  whatsapp: zWhatsapp,
  servicos: zServicos,
  formaPagamento: zFormaPagamento.optional(),
});

/** Executa `fn` com o input validado e transforma qualquer erro em { ok: false }. */
export async function executarAction<S extends z.ZodType, T>(
  esquema: S,
  entrada: unknown,
  fn: (dados: z.infer<S>) => Promise<T>,
): Promise<Resultado<T>> {
  const parse = esquema.safeParse(entrada);
  if (!parse.success) return { ok: false, erro: parse.error.issues[0]?.message ?? 'Dados inválidos' };
  try {
    return { ok: true, dados: await fn(parse.data) };
  } catch (e) {
    console.error('[action]', e);
    return { ok: false, erro: mensagemDeErro(e) };
  }
}

/** Erros de regra de negócio (new Error('…')) vão para o usuário; erros de infraestrutura não. */
function mensagemDeErro(e: unknown): string {
  if (e instanceof Error && e.constructor === Error && e.message) return e.message;
  return 'Não foi possível concluir agora. Tente novamente em instantes.';
}
