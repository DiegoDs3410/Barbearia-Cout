import { beforeEach, describe, expect, it } from 'vitest';
import { diaDaSemana } from '@/lib/datetime';
import { lerCamposEMV, validarPayloadPix } from '@/utils/pix';
import * as db from './storage';
import {
  agendar,
  cancelarAgendamento,
  concluirAgendamento,
  contratarPlano,
  criarBloqueio,
  getAvailableSlots,
  horariosLivres,
  marcarFalta,
} from './agenda';
import { proximoDiaUtil, usarBancoEmMemoria } from './testes-apoio';

beforeEach(() => {
  usarBancoEmMemoria();
});

describe('banco limpo', () => {
  it('começa sem clientes, agendamentos ou assinantes; usa os dados oficiais da barbearia', async () => {
    expect(await db.listarAssinaturas()).toHaveLength(0);
    expect(await db.listarClientesFixos()).toHaveLength(0);
    expect(await db.listarAgendamentos()).toHaveLength(0);
    expect(await db.listarServicos()).toHaveLength(5);
    expect((await db.listarPlanos()).map((p) => [p.id, p.precoCentavos])).toEqual([
      ['BRONZE', 9000],
      ['PRATA', 10000],
      ['OURO', 13000],
      ['DIAMANTE', 20000],
    ]);
    expect(await db.getChavePix()).toBe('11146542640');
    expect(await db.getWhatsappOficial()).toBe('553399101252');
  });
});

describe('fluxo de plano', () => {
  it('contratar → PENDENTE com Pix válido; aprovar → ATIVA com créditos e 30 dias', async () => {
    const r = await contratarPlano({ nome: 'Ana', whatsapp: '(33) 98888-1111', planoId: 'PRATA' });
    expect(r.assinatura.status).toBe('PENDENTE');
    expect(r.assinatura.whatsapp).toBe('5533988881111');
    expect(validarPayloadPix(r.pixPayload)).toBe(true);
    expect(lerCamposEMV(r.pixPayload)['54']).toBe('100.00');
    expect(r.linkComprovante).toMatch(/^https:\/\/wa\.me\/553399101252\?text=/);

    const agora = new Date('2027-01-01T12:00:00Z');
    const a = await db.aprovarAssinatura(r.assinatura.id, agora);
    expect(a.status).toBe('ATIVA');
    expect(a.creditosRestantes).toBe(4);
    expect(a.fim).toBe('2027-01-31T12:00:00.000Z');
  });

  it('chave Pix salva no admin tem prioridade', async () => {
    await db.salvarConfiguracoes({ pixChave: 'contato@cout.com' });
    const r = await contratarPlano({ nome: 'Ana', whatsapp: '33988881111', planoId: 'BRONZE' });
    expect(lerCamposEMV(lerCamposEMV(r.pixPayload)['26'])['01']).toBe('contato@cout.com');
  });
});

describe('agendamento com assinante', () => {
  it('R$ 0,00 ao agendar; crédito só desconta ao concluir', async () => {
    const { assinatura } = await contratarPlano({ nome: 'Ana', whatsapp: '33988881111', planoId: 'OURO' });
    await db.aprovarAssinatura(assinatura.id);
    const data = proximoDiaUtil();

    const { agendamento: ag } = await agendar({ data, hora: '09:30', nome: 'Ana', whatsapp: '33988881111', servicos: ['CABELO', 'BARBA'] });
    expect(ag.valorCentavos).toBe(0);
    expect(ag.assinaturaId).toBe(assinatura.id);
    expect((await db.getAssinatura(assinatura.id))?.creditosRestantes).toBe(4);

    const concluido = await concluirAgendamento(ag.id);
    expect(concluido.status).toBe('CONCLUIDO');
    expect(concluido.creditoConsumido).toBe(true);
    expect((await db.getAssinatura(assinatura.id))?.creditosRestantes).toBe(3);
    await expect(concluirAgendamento(ag.id)).rejects.toThrow(); // não desconta duas vezes
    expect((await db.getAssinatura(assinatura.id))?.creditosRestantes).toBe(3);
  });

  it('sem crédito na conclusão → cobra avulso e não deixa crédito negativo', async () => {
    const { assinatura } = await contratarPlano({ nome: 'Ana', whatsapp: '33988881111', planoId: 'BRONZE' });
    await db.aprovarAssinatura(assinatura.id);
    const data = proximoDiaUtil();
    const { agendamento: ag } = await agendar({ data, hora: '09:30', nome: 'Ana', whatsapp: '33988881111', servicos: ['CABELO'] });
    expect(ag.valorCentavos).toBe(0);

    await db.cancelarAssinatura(assinatura.id); // zera créditos
    const concluido = await concluirAgendamento(ag.id);
    expect(concluido.status).toBe('CONCLUIDO');
    expect(concluido.creditoConsumido).toBe(false);
    expect(concluido.assinaturaId).toBeUndefined();
    expect(concluido.valorCentavos).toBe(3500);
    expect((await db.getAssinatura(assinatura.id))?.creditosRestantes).toBe(0);
  });

  it('cancelar e faltar não consomem crédito; cancelar libera o horário', async () => {
    const { assinatura } = await contratarPlano({ nome: 'Ana', whatsapp: '33988881111', planoId: 'BRONZE' });
    await db.aprovarAssinatura(assinatura.id);
    const data = proximoDiaUtil();
    const { agendamento: ag } = await agendar({ data, hora: '10:15', nome: 'Ana', whatsapp: '33988881111', servicos: ['CABELO'] });
    expect((await getAvailableSlots(data)).find((s) => s.hora === '10:15')?.status).toBe('ocupado');
    await cancelarAgendamento(ag.id);
    expect((await db.getAssinatura(assinatura.id))?.creditosRestantes).toBe(4);
    expect((await getAvailableSlots(data)).find((s) => s.hora === '10:15')?.status).toBe('livre');
    await expect(marcarFalta(ag.id)).rejects.toThrow(/em aberto/);

    const { agendamento: ag2 } = await agendar({ data, hora: '11:00', nome: 'Ana', whatsapp: '33988881111', servicos: ['CABELO'] });
    await marcarFalta(ag2.id);
    expect((await db.getAssinatura(assinatura.id))?.creditosRestantes).toBe(4);
  });

  it('impede dupla reserva no mesmo horário', async () => {
    const data = proximoDiaUtil();
    await agendar({ data, hora: '14:30', nome: 'Bia', whatsapp: '33911112222', servicos: ['CABELO'] });
    await expect(
      agendar({ data, hora: '14:30', nome: 'Caio', whatsapp: '33933334444', servicos: ['BARBA'] }),
    ).rejects.toThrow(/não está mais disponível/);
  });

  it('impede dupla reserva em pedidos simultâneos', async () => {
    const data = proximoDiaUtil();
    const r = await Promise.allSettled([
      agendar({ data, hora: '15:15', nome: 'Bia', whatsapp: '33911112222', servicos: ['CABELO'] }),
      agendar({ data, hora: '15:15', nome: 'Caio', whatsapp: '33933334444', servicos: ['CABELO'] }),
    ]);
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect((await db.listarAgendamentos({ data })).filter((a) => a.hora === '15:15')).toHaveLength(1);
  });
});

describe('duração dos serviços', () => {
  it('Completo (90 min) reserva 2 slots de 45 min e não cabe antes do almoço às 11:00', async () => {
    const data = proximoDiaUtil();
    const completo: ('CABELO' | 'BARBA' | 'SOBRANCELHA')[] = ['CABELO', 'BARBA', 'SOBRANCELHA'];
    expect(await horariosLivres(data, completo)).not.toContain('11:00');
    expect(await horariosLivres(data, ['CABELO'])).toContain('11:00');

    const { agendamento: ag } = await agendar({ data, hora: '09:30', nome: 'Bia', whatsapp: '33911112222', servicos: completo });
    expect(ag.duracaoMin).toBe(90);
    const slots = await getAvailableSlots(data);
    expect(slots.find((s) => s.hora === '10:15')?.status).toBe('ocupado');
    // 08:45 + 90 min cruzaria o 09:30 já ocupado.
    expect(await horariosLivres(data, completo)).not.toContain('08:45');
    expect(await horariosLivres(data, ['CABELO'])).toContain('08:45');
  });
});

describe('bloqueios com conflito', () => {
  it('não grava sem confirmação e lista afetados; grava com confirmação sem cancelar ninguém', async () => {
    const data = proximoDiaUtil();
    const { agendamento: ag } = await agendar({ data, hora: '09:30', nome: 'Bia', whatsapp: '33911112222', servicos: ['CABELO'] });

    const tentativa = await criarBloqueio({ data, tipo: 'TURNO', turno: 'MANHA' });
    expect(tentativa.ok).toBe(false);
    if (!tentativa.ok) expect(tentativa.conflitos.agendamentos.map((a) => a.id)).toEqual([ag.id]);
    expect(await db.listarBloqueios(data)).toHaveLength(0);

    const ok = await criarBloqueio({ data, tipo: 'TURNO', turno: 'MANHA' }, true);
    expect(ok.ok).toBe(true);
    // O bloqueio não mexe no agendamento (avulso continua aguardando o Pix).
    expect((await db.getAgendamento(ag.id))?.status).toBe('PENDENTE_PAGAMENTO');
  });

  it('cliente fixo entra na lista de conflitos', async () => {
    const data = proximoDiaUtil();
    await db.salvarClienteFixo({ nome: 'Pedro', diaSemana: diaDaSemana(data), hora: '19:45', ativo: true });
    const r = await criarBloqueio({ data, tipo: 'TURNO', turno: 'NOITE' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.conflitos.clientesFixos.map((f) => f.nome)).toEqual(['Pedro']);
  });
});
