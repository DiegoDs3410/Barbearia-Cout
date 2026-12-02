/**
 * Regras de preço e crédito (CLAUDE.md §4.5) — funções puras.
 * Sempre recalcular no servidor; nunca confiar no valor vindo do cliente.
 */
import type { Assinatura, Plano, ServicoAvulso, ServicoBase } from '@/types/models';

export interface ResultadoPreco {
  /** Valor a cobrar no local, em centavos. */
  valorCentavos: number;
  /** Assinatura usada (consome 1 crédito ao concluir). */
  assinaturaId?: string;
  /** Serviços cobertos pelo plano. */
  inclusos: ServicoBase[];
  /** Serviços cobrados avulsos. */
  cobrados: ServicoBase[];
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
    if (!item) throw new Error(`Sem preço avulso cadastrado para ${s}`);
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
}): ResultadoPreco {
  const servicos = [...new Set(params.servicos)];
  const { assinatura, plano } = params;

  if (!assinaturaUtilizavel(assinatura, params.agora) || !plano || plano.id !== assinatura.planoId) {
    return { valorCentavos: precoAvulso(servicos, params.catalogo), inclusos: [], cobrados: servicos };
  }

  const inclusos = servicos.filter((s) => plano.servicos.includes(s));
  const cobrados = servicos.filter((s) => !plano.servicos.includes(s));

  // Nenhum serviço do plano escolhido → não usa crédito.
  if (inclusos.length === 0) {
    return { valorCentavos: precoAvulso(servicos, params.catalogo), inclusos: [], cobrados };
  }

  return {
    valorCentavos: precoAvulso(cobrados, params.catalogo),
    assinaturaId: assinatura.id,
    inclusos,
    cobrados,
  };
}
