import { describe, expect, it } from 'vitest';
import { getPlano } from '@/lib/plans';
import { SERVICOS_PADRAO } from '@/lib/padroes';
import type { Assinatura } from '@/types/models';
import { calcularPreco, precoAvulso } from './pricing';

const AGORA = new Date('2027-01-07T13:00:00Z');
const catalogo = [...SERVICOS_PADRAO];

const assinatura = (extra: Partial<Assinatura> = {}): Assinatura => ({
  id: 'a1', nome: 'João', whatsapp: '5533988887777', planoId: 'BRONZE', valorCentavos: 9000,
  status: 'ATIVA', criadoEm: '2027-01-01T00:00:00Z', inicio: '2027-01-01T00:00:00Z',
  fim: '2027-01-31T00:00:00Z', creditosRestantes: 2, ...extra,
});

describe('precoAvulso', () => {
  it('usa combo do catálogo quando bate exatamente', () => {
    expect(precoAvulso(['CABELO', 'BARBA'], catalogo)).toBe(6000);
    expect(precoAvulso(['SOBRANCELHA', 'BARBA', 'CABELO'], catalogo)).toBe(7000);
  });
  it('soma individuais quando não há combo', () => {
    expect(precoAvulso(['CABELO', 'SOBRANCELHA'], catalogo)).toBe(5000);
    expect(precoAvulso([], catalogo)).toBe(0);
  });
});

describe('calcularPreco', () => {
  it('sem assinatura → avulso', () => {
    const r = calcularPreco({ servicos: ['CABELO'], catalogo, agora: AGORA });
    expect(r).toMatchObject({ valorCentavos: 3500 });
    expect(r.assinaturaId).toBeUndefined();
  });

  it('tudo incluso no plano → R$ 0,00 e usa a assinatura', () => {
    const a = assinatura({ planoId: 'OURO' });
    const r = calcularPreco({ servicos: ['CABELO', 'BARBA', 'SOBRANCELHA'], catalogo, assinatura: a, plano: getPlano('OURO'), agora: AGORA });
    expect(r).toMatchObject({ valorCentavos: 0, assinaturaId: 'a1' });
  });

  it('serviço fora do plano → cobra só o não incluso e ainda usa crédito', () => {
    const r = calcularPreco({ servicos: ['CABELO', 'BARBA'], catalogo, assinatura: assinatura(), plano: getPlano('BRONZE'), agora: AGORA });
    expect(r).toMatchObject({ valorCentavos: 3000, assinaturaId: 'a1', inclusos: ['CABELO'], cobrados: ['BARBA'] });
  });

  it('nenhum serviço do plano → avulso, sem usar crédito', () => {
    const r = calcularPreco({ servicos: ['BARBA'], catalogo, assinatura: assinatura(), plano: getPlano('BRONZE'), agora: AGORA });
    expect(r).toMatchObject({ valorCentavos: 3000 });
    expect(r.assinaturaId).toBeUndefined();
  });

  it.each([
    ['sem créditos', { creditosRestantes: 0 }],
    ['vencida', { fim: '2027-01-05T00:00:00Z' }],
    ['pendente', { status: 'PENDENTE' as const }],
  ])('assinatura %s → avulso', (_n, extra) => {
    const r = calcularPreco({ servicos: ['CABELO'], catalogo, assinatura: assinatura(extra), plano: getPlano('BRONZE'), agora: AGORA });
    expect(r).toMatchObject({ valorCentavos: 3500 });
    expect(r.assinaturaId).toBeUndefined();
  });
});

describe('limite semanal do plano', () => {
  it('com 1 uso na semana, o plano não é usado e o motivo é informado', () => {
    const a = assinatura({ planoId: 'OURO' });
    const r = calcularPreco({ servicos: ['CABELO'], catalogo, assinatura: a, plano: getPlano('OURO'), agora: AGORA, usosPlanoNaSemana: 1 });
    expect(r).toMatchObject({ valorCentavos: 3500, motivoSemPlano: 'LIMITE_SEMANAL' });
    expect(r.assinaturaId).toBeUndefined();
  });

  it('sem uso na semana → plano normal', () => {
    const r = calcularPreco({ servicos: ['CABELO'], catalogo, assinatura: assinatura(), plano: getPlano('BRONZE'), agora: AGORA, usosPlanoNaSemana: 0 });
    expect(r).toMatchObject({ valorCentavos: 0, assinaturaId: 'a1' });
  });

  it('assinatura ativa sem crédito informa o motivo', () => {
    const r = calcularPreco({ servicos: ['CABELO'], catalogo, assinatura: assinatura({ creditosRestantes: 0 }), plano: getPlano('BRONZE'), agora: AGORA });
    expect(r.motivoSemPlano).toBe('SEM_CREDITO');
  });
});

describe('serviços criados no admin', () => {
  const comPigmentacao = [
    ...catalogo,
    { id: 'pigmentacao', nome: 'Pigmentação', componentes: ['PIGMENTACAO'], precoCentavos: 4000, duracaoMin: 30, ativo: true },
  ];

  it('código novo entra no preço avulso e no plano que o inclui', () => {
    expect(precoAvulso(['CABELO', 'PIGMENTACAO'], comPigmentacao)).toBe(7500);
    const plano = { ...getPlano('BRONZE'), id: 'PREMIUM', servicos: ['CABELO', 'PIGMENTACAO'] };
    const r = calcularPreco({ servicos: ['CABELO', 'PIGMENTACAO'], catalogo: comPigmentacao, assinatura: assinatura({ planoId: 'PREMIUM' }), plano, agora: AGORA });
    expect(r).toMatchObject({ valorCentavos: 0, assinaturaId: 'a1' });
  });

  it('serviço inativo não tem preço avulso', () => {
    const inativo = comPigmentacao.map((s) => (s.id === 'pigmentacao' ? { ...s, ativo: false } : s));
    expect(() => precoAvulso(['PIGMENTACAO'], inativo)).toThrow(/indisponível/);
  });
});
