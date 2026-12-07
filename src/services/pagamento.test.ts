/**
 * Pagamento antes da confirmação, limite de 1 corte/semana no plano,
 * horários extras e notificação.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lerCamposEMV, validarPayloadPix } from '@/utils/pix';
import * as db from './storage';
import {
  agendar,
  confirmarPagamentoAgendamento,
  confirmarPagamentoPlano,
  contratarPlano,
  cotarAgendamento,
  disponibilidadePublica,
  encaixar,
  getAvailableSlots,
  horariosLivres,
  cancelarAgendamento,
  recusarPagamentoAgendamento,
} from './agenda';
import { setNotificador, type MensagemNotificacao } from './notificacao';
import { usarBancoEmMemoria } from './testes-apoio';

// Segunda-feira 2027-01-04, 09:00 em São Paulo.
const AGORA = new Date('2027-01-04T12:00:00Z');
const TER = '2027-01-05';
const QUI = '2027-01-07';
const SAB = '2027-01-09';
const DOM = '2027-01-10';
const SEG_SEGUINTE = '2027-01-11';
const MIN = 60_000;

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

const cliente = { nome: 'Bia Souza', whatsapp: '33911112222' };

async function assinante(planoId = 'OURO') {
  const { assinatura } = await contratarPlano({ nome: 'Ana', whatsapp: '33988881111', planoId });
  return db.aprovarAssinatura(assinatura.id);
}
const ana = (data: string, hora: string, servicos = ['CABELO']) =>
  agendar({ data, hora, nome: 'Ana', whatsapp: '33988881111', servicos });

describe('agendamento avulso só confirma após o Pix', () => {
  it('fica PENDENTE_PAGAMENTO com Pix no valor exato e segura o horário', async () => {
    const { agendamento, pagamento } = await agendar({ ...cliente, data: TER, hora: '09:30', servicos: ['CABELO'] });
    expect(agendamento.status).toBe('PENDENTE_PAGAMENTO');
    expect(agendamento.expiraEm).toBe(new Date(AGORA.getTime() + 30 * MIN).toISOString());
    expect(pagamento).not.toBeNull();
    expect(validarPayloadPix(pagamento!.pixPayload)).toBe(true);
    expect(lerCamposEMV(pagamento!.pixPayload)['54']).toBe('35.00');
    expect(pagamento!.linkComprovante).toMatch(/^https:\/\/wa\.me\/553399101252\?text=/);
    expect(decodeURIComponent(pagamento!.linkComprovante)).toContain('Bia Souza');

    expect((await getAvailableSlots(TER)).find((s) => s.hora === '09:30')?.status).toBe('ocupado');
    expect(await horariosLivres(TER, ['CABELO'])).not.toContain('09:30');
    await expect(agendar({ nome: 'Caio', whatsapp: '33933334444', data: TER, hora: '09:30', servicos: ['BARBA'] })).rejects.toThrow(
      /não está mais disponível/,
    );
  });

  it('reserva expira no prazo e libera o horário', async () => {
    const { agendamento } = await agendar({ ...cliente, data: TER, hora: '09:30', servicos: ['CABELO'] });
    vi.setSystemTime(new Date(AGORA.getTime() + 31 * MIN));
    expect((await getAvailableSlots(TER)).find((s) => s.hora === '09:30')?.status).toBe('livre');
    expect((await db.getAgendamento(agendamento.id))?.status).toBe('EXPIRADO');
    const outro = await agendar({ nome: 'Caio', whatsapp: '33933334444', data: TER, hora: '09:30', servicos: ['BARBA'] });
    expect(outro.agendamento.status).toBe('PENDENTE_PAGAMENTO');
  });

  it('prazo da reserva é configurável no admin', async () => {
    await db.salvarConfiguracoes({ reservaPagamentoMin: 15 });
    const { agendamento } = await agendar({ ...cliente, data: TER, hora: '09:30', servicos: ['CABELO'] });
    expect(agendamento.expiraEm).toBe(new Date(AGORA.getTime() + 15 * MIN).toISOString());
    await expect(db.salvarConfiguracoes({ reservaPagamentoMin: 2 })).rejects.toThrow(/Prazo/);
  });

  it('"Confirmar Pagamento" efetiva o horário e notifica o barbeiro', async () => {
    const { agendamento } = await agendar({ ...cliente, data: TER, hora: '09:30', servicos: ['CABELO'] });
    const ok = await confirmarPagamentoAgendamento(agendamento.id);
    expect(ok.status).toBe('AGENDADO');
    expect(ok.pagamentoConfirmadoEm).toBe(AGORA.toISOString());
    expect(ok.expiraEm).toBeUndefined();
    expect(enviadas).toHaveLength(1);
    expect(enviadas[0].para).toBe('553399101252');
    expect(enviadas[0].texto).toContain('Bia Souza');
    expect(enviadas[0].texto).toContain('R$');
    await expect(confirmarPagamentoAgendamento(agendamento.id)).rejects.toThrow(/aguardando pagamento/);
    // Passou o prazo depois de confirmado: continua garantido.
    vi.setSystemTime(new Date(AGORA.getTime() + 60 * MIN));
    expect((await getAvailableSlots(TER)).find((s) => s.hora === '09:30')?.status).toBe('ocupado');
  });

  it('pagamento tardio: confirma se o horário ainda está livre, recusa se já foi ocupado', async () => {
    const a = await agendar({ ...cliente, data: TER, hora: '09:30', servicos: ['CABELO'] });
    const b = await agendar({ ...cliente, data: TER, hora: '13:00', servicos: ['CABELO'] });
    vi.setSystemTime(new Date(AGORA.getTime() + 40 * MIN));
    await encaixar({ nome: 'Caio', whatsapp: '33933334444', data: TER, hora: '13:00', servicos: ['CABELO'] });
    expect((await confirmarPagamentoAgendamento(a.agendamento.id)).status).toBe('AGENDADO');
    await expect(confirmarPagamentoAgendamento(b.agendamento.id)).rejects.toThrow(/já foi ocupado/);
  });

  it('"Recusar" cancela e libera o horário (sem notificar)', async () => {
    const { agendamento } = await agendar({ ...cliente, data: TER, hora: '09:30', servicos: ['CABELO'] });
    expect((await recusarPagamentoAgendamento(agendamento.id)).status).toBe('CANCELADO');
    expect((await getAvailableSlots(TER)).find((s) => s.hora === '09:30')?.status).toBe('livre');
    expect(enviadas).toHaveLength(0);
    await expect(recusarPagamentoAgendamento(agendamento.id)).rejects.toThrow();
  });

  it('encaixe do barbeiro entra confirmado (sem Pix)', async () => {
    const ag = await encaixar({ ...cliente, data: TER, hora: '09:30', servicos: ['CABELO'] });
    expect(ag.status).toBe('AGENDADO');
  });

  it('serviço desativado não pode ser agendado', async () => {
    const barba = (await db.listarServicos()).find((s) => s.id === 'barba')!;
    await db.salvarServico({ ...barba, ativo: false });
    await expect(agendar({ ...cliente, data: TER, hora: '09:30', servicos: ['BARBA'] })).rejects.toThrow(/não está disponível/);
  });
});

describe('planos: créditos só após confirmar o pagamento', () => {
  it('assinatura pendente não dá crédito: o cliente paga avulso', async () => {
    await contratarPlano({ nome: 'Ana', whatsapp: '33988881111', planoId: 'OURO' });
    const { agendamento, pagamento } = await ana(TER, '09:30');
    expect(agendamento.assinaturaId).toBeUndefined();
    expect(agendamento.status).toBe('PENDENTE_PAGAMENTO');
    expect(pagamento?.valorCentavos).toBe(3500);
  });

  it('confirmar pagamento do plano libera créditos e notifica', async () => {
    const { assinatura } = await contratarPlano({ nome: 'Ana', whatsapp: '33988881111', planoId: 'PRATA' });
    const ativa = await confirmarPagamentoPlano(assinatura.id);
    expect(ativa.status).toBe('ATIVA');
    expect(ativa.creditosRestantes).toBe(4);
    expect(enviadas).toHaveLength(1);
    expect(enviadas[0].texto).toContain('Prata');
  });

  it('assinante com tudo coberto é agendado direto, sem Pix', async () => {
    await assinante();
    const { agendamento, pagamento } = await ana(TER, '09:30', ['CABELO', 'BARBA']);
    expect(agendamento.status).toBe('AGENDADO');
    expect(agendamento.valorCentavos).toBe(0);
    expect(pagamento).toBeNull();
  });
});

describe('limite de 1 corte por semana pelo plano (segunda a domingo)', () => {
  it('2º atendimento na mesma semana não usa o plano; semana seguinte libera', async () => {
    const a = await assinante();
    const primeiro = await ana(TER, '09:30');
    expect(primeiro.agendamento.assinaturaId).toBe(a.id);

    const cot = await cotarAgendamento('33988881111', ['CABELO'], QUI);
    expect(cot.assinaturaId).toBeUndefined();
    expect(cot.motivoSemPlano).toBe('LIMITE_SEMANAL');
    expect(cot.valorCentavos).toBe(3500);

    const segundo = await ana(QUI, '09:30');
    expect(segundo.agendamento.assinaturaId).toBeUndefined();
    expect(segundo.agendamento.status).toBe('PENDENTE_PAGAMENTO');
    expect(segundo.pagamento?.valorCentavos).toBe(3500);

    const outraSemana = await ana(SEG_SEGUINTE, '09:30');
    expect(outraSemana.agendamento.assinaturaId).toBe(a.id);
    expect(outraSemana.agendamento.valorCentavos).toBe(0);
  });

  it('domingo pertence à semana que começou na segunda', async () => {
    await assinante();
    await db.salvarHorarioExtra(DOM, '09:00'); // domingo é fechado pela grade
    await ana(TER, '09:30');
    expect((await cotarAgendamento('33988881111', ['CABELO'], DOM)).motivoSemPlano).toBe('LIMITE_SEMANAL');
    expect((await cotarAgendamento('33988881111', ['CABELO'], SEG_SEGUINTE)).motivoSemPlano).toBeUndefined();
  });

  it('cancelado não conta como uso da semana', async () => {
    await assinante();
    const { agendamento } = await ana(TER, '09:30');
    await cancelarAgendamento(agendamento.id);
    expect((await ana(QUI, '09:30')).agendamento.valorCentavos).toBe(0);
  });

  it('pedidos simultâneos na mesma semana: só um usa o plano (trava no servidor)', async () => {
    await assinante();
    const r = await Promise.allSettled([ana(TER, '09:30'), ana(QUI, '09:30')]);
    const ok = r.filter((x) => x.status === 'fulfilled');
    expect(ok).toHaveLength(1);
    const falhou = r.find((x) => x.status === 'rejected') as PromiseRejectedResult;
    expect(String(falhou.reason)).toMatch(/por semana/);
  });

  it('encaixe do barbeiro também respeita o limite (cobra avulso)', async () => {
    await assinante();
    await ana(TER, '09:30');
    const ag = await encaixar({ nome: 'Ana', whatsapp: '33988881111', data: QUI, hora: '09:30', servicos: ['CABELO'] });
    expect(ag.assinaturaId).toBeUndefined();
    expect(ag.valorCentavos).toBe(3500);
  });
});

describe('horários extras', () => {
  it('sábado 07:30 antes da abertura: aparece, reserva e ocupa o 08:00 encostado', async () => {
    expect(await horariosLivres(SAB, ['CABELO'])).not.toContain('07:30');
    await db.salvarHorarioExtra(SAB, '07:30');
    expect(await horariosLivres(SAB, ['CABELO'])).toContain('07:30');

    const { agendamento } = await agendar({ ...cliente, data: SAB, hora: '07:30', servicos: ['CABELO'] });
    expect(agendamento.duracaoMin).toBe(45);
    const slots = await getAvailableSlots(SAB);
    expect(slots.find((s) => s.hora === '07:30')?.extra).toBe(true);
    expect(slots.find((s) => s.hora === '08:00')?.status).toBe('ocupado');
  });

  it('dia fechado com horário extra deixa de aparecer como fechado; remover fecha de novo', async () => {
    const extra = await db.salvarHorarioExtra(DOM, '10:00');
    expect(await db.salvarHorarioExtra(DOM, '10:00')).toEqual(extra); // idempotente
    const dias = await disponibilidadePublica(['CABELO'], 7);
    expect(dias.find((d) => d.data === DOM)).toMatchObject({ fechado: false, horarios: ['10:00'] });

    await db.removerHorarioExtra(extra.id);
    expect((await disponibilidadePublica(['CABELO'], 7)).find((d) => d.data === DOM)?.fechado).toBe(true);
  });

  it('bloqueio de dia também fecha os extras', async () => {
    await db.salvarHorarioExtra(SAB, '07:30');
    await db.salvarBloqueio({ data: SAB, tipo: 'DIA' });
    expect(await horariosLivres(SAB, ['CABELO'])).toEqual([]);
  });
});
