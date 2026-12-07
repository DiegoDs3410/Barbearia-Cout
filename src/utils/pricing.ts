/**
 * Regras de preço e crédito (CLAUDE.md §4.5) — funções puras.
 * Sempre recalcular no servidor; nunca confiar no valor vindo do cliente.
 */
import { LIMITE_USOS_PLANO_SEMANA } from '@/lib/config';
import type { Assinatura, Plano, ServicoAvulso, ServicoBase } from '@/types/models';

/** Por que um assinante foi cobrado avulso (para a tela explicar). */
export type MotivoSemPlano = 'LIMITE_SEMANAL' | 'SEM_CREDITO' | 'NAO_INCLUSO';

export interface ResultadoPreco {
  /** Valor a cobrar no local, em centavos. */
  valorCentavos: number;
  /** Assinatura usada (consome 1 crédito ao concluir). */
  assinaturaId?: string;
  /** Serviços cobertos pelo plano. */
  inclusos: ServicoBase[];
  /** Serviços cobrados avulsos. */
  cobrados: ServicoBase[];
  /** Preenchido quando há assinatura ativa mas o plano não foi usado. */
  motivoSemPlano?: MotivoSemPlano;
}

function mesmoConjunto(a: ServicoBase[], b: ServicoBase[]): boolean {
  return a.length === b.length && a.every((s) => b.includes(s));
}

/**
 * Preço avulso de um conjunto de serviços base: usa o combo do catálogo
 * que bate exatamente (ex.: Cabelo + Barba = R$ 60); senão soma os individuais.
 */
export function precoAvulso(servicos: ServicoBase[], catalogo: ServicoAvulso[]): number {
  const unicos = [...new Set(servicos)];
  if (unicos.length === 0) return 0;
  const ativos = catalogo.filter((c) => c.ativo);
  const combo = ativos.find((c) => mesmoConjunto(c.componentes, unicos));
  if (combo) return combo.precoCentavos;
  return unicos.reduce((total, s) => {
    const item = ativos.find((c) => mesmoConjunto(c.componentes, [s]));
    if (!item) throw new Error(`Serviço indisponível no momento: ${s}`);
    return total + item.precoCentavos;
  }, 0);
}

/**
 * Duração estimada (min) de um conjunto de serviços: combo exato do catálogo
 * ou soma dos individuais.
 */
export function duracaoServicos(servicos: ServicoBase[], catalogo: ServicoAvulso[]): number {
  const unicos = [...new Set(servicos)];
  if (unicos.length === 0) return 0;
  const ativos = catalogo.filter((c) => c.ativo);
  const combo = ativos.find((c) => mesmoConjunto(c.componentes, unicos));
  if (combo) return combo.duracaoMin;
  return unicos.reduce(
    (total, s) => total + (ativos.find((c) => mesmoConjunto(c.componentes, [s]))?.duracaoMin ?? 0),
    0,
  );
}

/** A assinatura pode ser usada agora? (ativa, na validade e com crédito) */
export function assinaturaUtilizavel(a: Assinatura | undefined, agora: Date = new Date()): a is Assinatura {
  return (
    !!a &&
    a.status === 'ATIVA' &&
    !!a.fim &&
    new Date(a.fim).getTime() > agora.getTime() &&
    a.creditosRestantes > 0
  );
}

export function calcularPreco(params: {
  servicos: ServicoBase[];
  catalogo: ServicoAvulso[];
  assinatura?: Assinatura;
  plano?: Plano;
  agora?: Date;
  /**
   * Atendimentos com crédito desta assinatura já marcados na mesma semana
   * (seg–dom) da data escolhida. Atingido o limite, o plano não é usado.
   */
  usosPlanoNaSemana?: number;
}): ResultadoPreco {
  const servicos = [...new Set(params.servicos)];
  const { assinatura, plano } = params;
  const avulso = (motivoSemPlano?: MotivoSemPlano): ResultadoPreco => ({
    valorCentavos: precoAvulso(servicos, params.catalogo),
    inclusos: [],
    cobrados: servicos,
    ...(motivoSemPlano ? { motivoSemPlano } : {}),
  });

  if (!assinaturaUtilizavel(assinatura, params.agora) || !plano || plano.id !== assinatura.planoId) {
    const ativaSemCredito =
      !!assinatura && assinatura.status === 'ATIVA' && assinatura.creditosRestantes <= 0 && !!plano;
    return avulso(ativaSemCredito ? 'SEM_CREDITO' : undefined);
  }

  const inclusos = servicos.filter((s) => plano.servicos.includes(s));
  const cobrados = servicos.filter((s) => !plano.servicos.includes(s));

  // Nenhum serviço do plano escolhido → não usa crédito.
  if (inclusos.length === 0) return avulso('NAO_INCLUSO');

  // Trava semanal: no máximo LIMITE_USOS_PLANO_SEMANA atendimento(s) pelo plano por semana.
  if ((params.usosPlanoNaSemana ?? 0) >= LIMITE_USOS_PLANO_SEMANA) return avulso('LIMITE_SEMANAL');

  return {
    valorCentavos: precoAvulso(cobrados, params.catalogo),
    assinaturaId: assinatura.id,
    inclusos,
    cobrados,
  };
}
