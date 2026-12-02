import { beforeEach, describe, expect, it } from 'vitest';
import { diaDaSemana, hojeNaBarbearia, somarDias } from '@/lib/datetime';
import { lerCamposEMV } from '@/utils/pix';
import * as db from './storage';
import { getRepositorio } from './repositorio';
import {
  contratarPlano,
  encaixar,
  getAvailableSlots,
  horariosParaEncaixe,
  linhaDoTempoAdmin,
  proximaOcorrenciaFixo,
} from './agenda';
import { proximoDiaUtil, usarBancoEmMemoria } from './testes-apoio';

beforeEach(() => {
  usarBancoEmMemoria();
});

describe('renovar assinatura (+30 dias)', () => {
  it('novo ciclo a partir de agora, créditos do plano sem acumular', async () => {
    const { assinatura } = await contratarPlano({ nome: 'Ana', whatsapp: '33988881111', planoId: 'OURO' });
    await db.aprovarAssinatura(assinatura.id, new Date('2027-01-01T12:00:00Z'));
    // Simula créditos já usados no ciclo atual.
    await (await getRepositorio()).atualizarAssinatura(assinatura.id, { creditosRestantes: 1 });
    const r = await db.renovarAssinatura(assinatura.id, new Date('2027-01-20T12:00:00Z'));
    expect(r.status).toBe('ATIVA');
    expect(r.creditosRestantes).toBe(4);
    expect(r.inicio).toBe('2027-01-20T12:00:00.000Z');
    expect(r.fim).toBe('2027-02-19T12:00:00.000Z');
  });

  it('reativa assinatura expirada e recusa renovar pendente', async () => {
    const { assinatura } = await contratarPlano({ nome: 'Ana', whatsapp: '33988881111', planoId: 'DIAMANTE' });
    await expect(db.renovarAssinatura(assinatura.id)).rejects.toThrow();
    await db.aprovarAssinatura(assinatura.id, new Date('2020-01-01T12:00:00Z'));
    await db.sincronizarExpiradas();
    const expirada = await db.getAssinatura(assinatura.id);
    expect(expirada?.status).toBe('EXPIRADA');
    expect(expirada?.creditosRestantes).toBe(0);
    expect((await db.renovarAssinatura(assinatura.id)).creditosRestantes).toBe(8);
  });

  it('assinatura expirada não é reconhecida no agendamento', async () => {
    const { assinatura } = await contratarPlano({ nome: 'Ana', whatsapp: '33988881111', planoId: 'BRONZE' });
    await db.aprovarAssinatura(assinatura.id, new Date('2020-01-01T12:00:00Z'));
    expect(await db.getAssinaturaAtivaPorWhatsapp('33988881111')).toBeUndefined();
  });
});

describe('preço de plano editável no admin', () => {
  it('Pix e assinatura usam o preço salvo', async () => {
    await db.salvarPrecoPlano('BRONZE', 9500);
    const r = await contratarPlano({ nome: 'Ana', whatsapp: '33988881111', planoId: 'BRONZE' });
    expect(r.assinatura.valorCentavos).toBe(9500);
    expect(lerCamposEMV(r.pixPayload)['54']).toBe('95.00');
    await expect(db.salvarPrecoPlano('BRONZE', 0)).rejects.toThrow();
  });

  it('WhatsApp oficial salvo no admin tem prioridade', async () => {
    await db.salvarConfiguracoes({ whatsappOficial: '5533999101252' });
    const r = await contratarPlano({ nome: 'Ana', whatsapp: '33988881111', planoId: 'BRONZE' });
    expect(r.linkComprovante).toMatch(/^https:\/\/wa\.me\/5533999101252\?/);
  });
});

describe('clientes fixos', () => {
  it('bloqueia o slot toda semana e "liberar nesta data" reabre só aquele dia', async () => {
    const data = proximoDiaUtil();
    const fixo = await db.salvarClienteFixo({ nome: 'Caio', diaSemana: diaDaSemana(data), hora: '17:30', ativo: true });
    expect((await getAvailableSlots(data)).find((s) => s.hora === '17:30')?.status).toBe('cliente_fixo');
    expect((await getAvailableSlots(somarDias(data, 7))).find((s) => s.hora === '17:30')?.status).toBe('cliente_fixo');

    const exc = await db.liberarFixoNaData(fixo.id, data);
    expect(await db.liberarFixoNaData(fixo.id, data)).toEqual(exc); // idempotente
    expect((await getAvailableSlots(data)).find((s) => s.hora === '17:30')?.status).toBe('livre');
    expect((await getAvailableSlots(somarDias(data, 7))).find((s) => s.hora === '17:30')?.status).toBe('cliente_fixo');

    await expect(db.liberarFixoNaData(fixo.id, somarDias(data, 1))).rejects.toThrow(/dia da semana/);
    await expect(
      db.salvarClienteFixo({ nome: 'Outro', diaSemana: diaDaSemana(data), hora: '17:30', ativo: true }),
    ).rejects.toThrow(/Já existe/);

    await db.removerClienteFixo(fixo.id);
    expect(await db.listarExcecoesFixos()).toHaveLength(0);
  });
});

describe('encaixe e linha do tempo do admin', () => {
  it('encaixe ignora antecedência mas não sobrepõe agendamentos', async () => {
    const hoje = hojeNaBarbearia();
    // Força a grade de hoje aberta o dia todo para o teste não depender do dia.
    const grade = (await db.getConfiguracoes()).grade;
    grade[diaDaSemana(hoje)] = { aberto: true, abertura: '00:00', fechamento: '23:30' };
    await db.salvarConfiguracoes({ grade });

    expect(await horariosParaEncaixe(hoje, ['CABELO'])).toContain('00:00');
    const ag = await encaixar({ data: hoje, hora: '00:00', nome: 'Zé', whatsapp: '33988881111', servicos: ['CABELO'] });
    expect(ag.status).toBe('AGENDADO');
    await expect(
      encaixar({ data: hoje, hora: '00:00', nome: 'Outro', whatsapp: '33977771111', servicos: ['BARBA'] }),
    ).rejects.toThrow(/disponível/);
  });

  it('classifica slots: avulso, assinante, continuação, fixo, bloqueado e livre', async () => {
    const data = proximoDiaUtil();
    const { assinatura } = await contratarPlano({ nome: 'Ana', whatsapp: '33988881111', planoId: 'OURO' });
    await db.aprovarAssinatura(assinatura.id);
    await encaixar({ data, hora: '09:30', nome: 'Ana', whatsapp: '33988881111', servicos: ['CABELO', 'BARBA'] }); // 90 min
    await encaixar({ data, hora: '14:30', nome: 'Beto', whatsapp: '33977771111', servicos: ['CABELO'] });
    await db.salvarClienteFixo({ nome: 'Caio', diaSemana: diaDaSemana(data), hora: '19:45', ativo: true });
    await db.salvarBloqueio({ data, tipo: 'TURNO', turno: 'MANHA' });

    const linha = await linhaDoTempoAdmin(data);
    const em = (h: string) => linha.find((i) => i.hora === h)?.status;
    expect(em('09:30')).toBe('ASSINANTE'); // agendamento aparece mesmo com bloqueio posterior
    expect(em('10:15')).toBe('CONTINUACAO');
    expect(em('11:00')).toBe('BLOQUEADO');
    expect(em('14:30')).toBe('AVULSO');
    expect(em('19:45')).toBe('FIXO');
    expect(em('15:15')).toBe('LIVRE');
  });

  it('próxima ocorrência do fixo', () => {
    const d = proximaOcorrenciaFixo({ diaSemana: 5 }, '2027-01-04'); // segunda
    expect(d).toBe('2027-01-08');
    expect(proximaOcorrenciaFixo({ diaSemana: 1 }, '2027-01-04')).toBe('2027-01-04');
  });
});
