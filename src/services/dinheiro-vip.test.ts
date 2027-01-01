/** Pagamento em dinheiro (barbeiro confirma) e clientes VIP com código. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as db from './storage';
import {
  agendar,
  confirmarPagamentoAgendamento,
  confirmarPagamentoPlano,
  consultarAssinante,
  contratarPlano,
  cotarAgendamento,
  getAvailableSlots,
  recusarPagamentoAgendamento,
} from './agenda';
import { getRepositorio } from './repositorio';
import { setNotificador, type MensagemNotificacao } from './notificacao';
import { usarBancoEmMemoria } from './testes-apoio';
import { codigoComFormatoValido, lerCodigoDigitado } from './codigo-acesso';
import {
  criarClienteVip,
  definirVipAtivo,
  entrarComCodigoVip,
  gerarCodigoVip,
  listarClientesVip,
  trocarCodigoVip,
  vipAtivo,
} from './vip';

// Segunda-feira 2027-01-04, 09:00 em São Paulo.
const AGORA = new Date('2027-01-04T12:00:00Z');
const TER = '2027-01-05';
const HORA_MS = 60 * 60_000;
const cliente = { nome: 'Bia Souza', whatsapp: '33911112222' };

let enviadas: MensagemNotificacao[] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AGORA);
  usarBancoEmMemoria();
  enviadas = [];
  setNotificador({ nome: 'teste', enviar: async (m) => void enviadas.push(m) });
});

afterEach(() => {
  setNotificador(null);
  vi.useRealTimers();
});

describe('agendamento pago em dinheiro', () => {
  it('fica aguardando o barbeiro, sem Pix e sem prazo, e segura o horário', async () => {
    const { agendamento, pagamento } = await agendar({ ...cliente, data: TER, hora: '09:30', servicos: ['CABELO'], formaPagamento: 'DINHEIRO' });
    expect(agendamento.status).toBe('PENDENTE_PAGAMENTO');
    expect(agendamento.formaPagamento).toBe('DINHEIRO');
    expect(agendamento.expiraEm).toBeUndefined();
    expect(pagamento).toBeNull();

    vi.setSystemTime(new Date(AGORA.getTime() + 5 * HORA_MS));
    expect((await getAvailableSlots(TER)).find((s) => s.hora === '09:30')?.status).toBe('ocupado');
    expect((await db.getAgendamento(agendamento.id))?.status).toBe('PENDENTE_PAGAMENTO');
  });

  it('barbeiro confirma → AGENDADO, com aviso de dinheiro', async () => {
    const { agendamento } = await agendar({ ...cliente, data: TER, hora: '09:30', servicos: ['CABELO'], formaPagamento: 'DINHEIRO' });
    const ok = await confirmarPagamentoAgendamento(agendamento.id);
    expect(ok.status).toBe('AGENDADO');
    expect(ok.formaPagamento).toBe('DINHEIRO');
    expect(enviadas.at(-1)?.texto).toMatch(/dinheiro/i);
  });

  it('barbeiro recusa → horário livre', async () => {
    const { agendamento } = await agendar({ ...cliente, data: TER, hora: '09:30', servicos: ['CABELO'], formaPagamento: 'DINHEIRO' });
    await recusarPagamentoAgendamento(agendamento.id);
    expect((await getAvailableSlots(TER)).find((s) => s.hora === '09:30')?.status).toBe('livre');
  });

  it('sem escolha continua sendo Pix', async () => {
    const { agendamento, pagamento } = await agendar({ ...cliente, data: TER, hora: '09:30', servicos: ['CABELO'] });
    expect(agendamento.formaPagamento).toBe('PIX');
    expect(agendamento.expiraEm).toBeDefined();
    expect(pagamento).not.toBeNull();
  });
});

describe('clientes VIP', () => {
  it('gera código legível e único', async () => {
    const codigo = gerarCodigoVip();
    expect(codigoComFormatoValido(codigo)).toBe(true);
    expect(codigo.slice(4)).not.toMatch(/[01OIL]/);
    const a = await criarClienteVip({ nome: 'Carlos  Lima', whatsapp: '(33) 98888-7777' });
    expect(a.nome).toBe('Carlos Lima');
    expect(a.whatsapp).toBe('5533988887777');
    expect(a.ativo).toBe(true);
    expect(codigoComFormatoValido(a.codigo)).toBe(true);
    expect(await listarClientesVip()).toHaveLength(1);
  });

  it('entra com o código, aceitando minúsculas e sem o traço', async () => {
    const a = await criarClienteVip({ nome: 'Carlos Lima', whatsapp: '33988887777' });
    expect((await entrarComCodigoVip(a.codigo))?.id).toBe(a.id);
    expect((await entrarComCodigoVip(a.codigo.toLowerCase().replace('-', ' ')))?.id).toBe(a.id);
    expect(lerCodigoDigitado(' vip-abc234 ')).toEqual(['VIP-ABC234']);
    expect(lerCodigoDigitado('abc234')).toEqual(['VIP-ABC234', 'PLANO-ABC234']);
    expect(await entrarComCodigoVip('VIP-ZZZZZZ')).toBeNull();
    expect(await entrarComCodigoVip('qualquer coisa')).toBeNull();
  });

  it('desativado ou com código trocado não entra mais', async () => {
    const a = await criarClienteVip({ nome: 'Carlos Lima', whatsapp: '33988887777' });
    const novo = await trocarCodigoVip(a.id);
    expect(novo.codigo).not.toBe(a.codigo);
    expect(await entrarComCodigoVip(a.codigo)).toBeNull();
    expect((await entrarComCodigoVip(novo.codigo))?.id).toBe(a.id);

    await definirVipAtivo(a.id, false);
    expect(await entrarComCodigoVip(novo.codigo)).toBeNull();
    expect(await vipAtivo(a.id)).toBe(false);
  });

  it('valida nome e WhatsApp', async () => {
    await expect(criarClienteVip({ nome: 'A', whatsapp: '33988887777' })).rejects.toThrow(/nome/i);
    await expect(criarClienteVip({ nome: 'Carlos', whatsapp: '123' })).rejects.toThrow(/WhatsApp/);
  });
});

describe('código do plano', () => {
  async function assinaturaAtiva() {
    const { assinatura } = await contratarPlano({ nome: 'Ana', whatsapp: '33988881111', planoId: 'OURO' });
    expect(assinatura.status).toBe('PENDENTE');
    expect(assinatura.codigo).toBeUndefined();
    return confirmarPagamentoPlano(assinatura.id);
  }

  it('barbeiro ativa → gera PLANO-XXXXXX e o login acha a assinatura', async () => {
    const a = await assinaturaAtiva();
    expect(a.status).toBe('ATIVA');
    expect(a.codigo).toMatch(/^PLANO-[2-9A-HJ-KM-NP-Z]{6}$/);
    expect((await db.getAssinaturaAtivaPorCodigo(a.codigo!))?.id).toBe(a.id);
    expect(lerCodigoDigitado(a.codigo!.toLowerCase())).toEqual([a.codigo]);
  });

  it('no site, o plano só vale com o código digitado', async () => {
    const a = await assinaturaAtiva();
    const semCodigo = await cotarAgendamento('33988881111', ['CABELO'], TER, undefined, {});
    expect(semCodigo.assinaturaId).toBeUndefined();
    expect(semCodigo.valorCentavos).toBeGreaterThan(0);
    expect(await consultarAssinante('33988881111', {})).toBeNull();

    const comCodigo = await cotarAgendamento('33988881111', ['CABELO'], TER, undefined, { assinaturaIdDoLogin: a.id });
    expect(comCodigo.assinaturaId).toBe(a.id);
    expect(comCodigo.valorCentavos).toBe(0);
    expect((await consultarAssinante('33988881111', { assinaturaIdDoLogin: a.id }))?.planoNome).toBeTruthy();

    const { agendamento } = await agendar({
      nome: 'Ana',
      whatsapp: '33988881111',
      data: TER,
      hora: '09:30',
      servicos: ['CABELO'],
      acessoPlano: { assinaturaIdDoLogin: a.id },
    });
    expect(agendamento.assinaturaId).toBe(a.id);
    expect(agendamento.status).toBe('AGENDADO');
  });

  it('assinatura antiga sem código continua valendo pelo WhatsApp', async () => {
    const a = await assinaturaAtiva();
    await (await getRepositorio()).atualizarAssinatura(a.id, { codigo: undefined });
    const preco = await cotarAgendamento('33988881111', ['CABELO'], TER, undefined, {});
    expect(preco.assinaturaId).toBe(a.id);
    const comCodigo = await db.gerarCodigoAssinatura(a.id);
    expect(comCodigo.codigo).toMatch(/^PLANO-/);
    expect((await cotarAgendamento('33988881111', ['CABELO'], TER, undefined, {})).assinaturaId).toBeUndefined();
  });

  it('plano vencido ou cancelado: código não entra', async () => {
    const a = await assinaturaAtiva();
    await db.cancelarAssinatura(a.id);
    expect(await db.getAssinaturaAtivaPorCodigo(a.codigo!)).toBeUndefined();
  });
});
