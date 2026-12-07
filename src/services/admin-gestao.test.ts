/** Controle total do barbeiro: editar/excluir agendamentos, créditos, serviços, planos e grade. */
import { beforeEach, describe, expect, it } from 'vitest';
import { GRADE_PADRAO } from '@/lib/padroes';
import * as db from './storage';
import {
  agendar,
  concluirAgendamento,
  contratarPlano,
  editarAgendamento,
  encaixar,
  excluirAgendamento,
  getAvailableSlots,
} from './agenda';
import { proximoDiaUtil, usarBancoEmMemoria } from './testes-apoio';

beforeEach(() => {
  usarBancoEmMemoria();
});

const base = { nome: 'Bia', whatsapp: '33911112222', servicos: ['CABELO'] };

async function assinanteOuro() {
  const { assinatura } = await contratarPlano({ nome: 'Ana', whatsapp: '33988881111', planoId: 'OURO' });
  return db.aprovarAssinatura(assinatura.id);
}

describe('editar agendamento', () => {
  it('move de horário, troca nome/serviços e recalcula valor e duração', async () => {
    const data = proximoDiaUtil();
    const ag = await encaixar({ ...base, data, hora: '09:30' });
    const editado = await editarAgendamento(ag.id, {
      ...base,
      nome: 'Beatriz',
      data,
      hora: '14:30',
      servicos: ['CABELO', 'BARBA'],
      status: 'AGENDADO',
    });
    expect(editado).toMatchObject({ nome: 'Beatriz', hora: '14:30', valorCentavos: 6000, duracaoMin: 90 });
    const slots = await getAvailableSlots(data);
    expect(slots.find((s) => s.hora === '09:30')?.status).toBe('livre');
    expect(slots.find((s) => s.hora === '15:15')?.status).toBe('ocupado');
  });

  it('não deixa mover para horário ocupado; editar só o nome no mesmo horário funciona', async () => {
    const data = proximoDiaUtil();
    const a = await encaixar({ ...base, data, hora: '09:30' });
    await encaixar({ ...base, nome: 'Caio', whatsapp: '33933334444', data, hora: '13:00' });
    await expect(editarAgendamento(a.id, { ...base, data, hora: '13:00', status: 'AGENDADO' })).rejects.toThrow(/não está livre/);
    expect((await editarAgendamento(a.id, { ...base, nome: 'Bia Lima', data, hora: '09:30', status: 'AGENDADO' })).nome).toBe('Bia Lima');
  });

  it('valor manual tem prioridade', async () => {
    const data = proximoDiaUtil();
    const ag = await encaixar({ ...base, data, hora: '09:30' });
    const r = await editarAgendamento(ag.id, { ...base, data, hora: '09:30', status: 'AGENDADO', valorCentavos: 2500 });
    expect(r.valorCentavos).toBe(2500);
  });

  it('ir para CONCLUIDO desconta crédito; sair de CONCLUIDO devolve', async () => {
    const a = await assinanteOuro();
    const data = proximoDiaUtil();
    const { agendamento } = await agendar({ ...base, nome: 'Ana', whatsapp: '33988881111', data, hora: '09:30' });
    const dados = { ...base, nome: 'Ana', whatsapp: '33988881111', data, hora: '09:30' };

    const concluido = await editarAgendamento(agendamento.id, { ...dados, status: 'CONCLUIDO' });
    expect(concluido.creditoConsumido).toBe(true);
    expect((await db.getAssinatura(a.id))?.creditosRestantes).toBe(3);

    const reaberto = await editarAgendamento(agendamento.id, { ...dados, status: 'AGENDADO' });
    expect(reaberto.creditoConsumido).toBe(false);
    expect(reaberto.status).toBe('AGENDADO');
    expect((await db.getAssinatura(a.id))?.creditosRestantes).toBe(4);
  });

  it('reabrir um cancelado revalida o horário', async () => {
    const data = proximoDiaUtil();
    const a = await encaixar({ ...base, data, hora: '09:30' });
    await editarAgendamento(a.id, { ...base, data, hora: '09:30', status: 'CANCELADO' });
    await encaixar({ ...base, nome: 'Caio', whatsapp: '33933334444', data, hora: '09:30' });
    await expect(editarAgendamento(a.id, { ...base, data, hora: '09:30', status: 'AGENDADO' })).rejects.toThrow(/não está livre/);
  });
});

describe('excluir agendamento', () => {
  it('remove e devolve o crédito já consumido', async () => {
    const a = await assinanteOuro();
    const data = proximoDiaUtil();
    const { agendamento } = await agendar({ ...base, nome: 'Ana', whatsapp: '33988881111', data, hora: '09:30' });
    await concluirAgendamento(agendamento.id);
    expect((await db.getAssinatura(a.id))?.creditosRestantes).toBe(3);
    await excluirAgendamento(agendamento.id);
    expect(await db.getAgendamento(agendamento.id)).toBeUndefined();
    expect((await db.getAssinatura(a.id))?.creditosRestantes).toBe(4);
  });
});

describe('ajuste manual de créditos', () => {
  it('altera o saldo de assinatura ativa, com limites', async () => {
    const a = await assinanteOuro();
    expect((await db.ajustarCreditos(a.id, 7)).creditosRestantes).toBe(7);
    await expect(db.ajustarCreditos(a.id, -1)).rejects.toThrow();
    await expect(db.ajustarCreditos(a.id, 100)).rejects.toThrow();
    const { assinatura: pendente } = await contratarPlano({ nome: 'Leo', whatsapp: '33977771111', planoId: 'BRONZE' });
    await expect(db.ajustarCreditos(pendente.id, 2)).rejects.toThrow(/ativas/);
  });
});

describe('serviços criados no admin', () => {
  it('cria serviço novo com código próprio, agendável e desativável', async () => {
    const s = await db.salvarServicoAdmin({ nome: 'Pigmentação', precoCentavos: 4000, duracaoMin: 30, ativo: true, descricao: 'Barba' });
    expect(s).toMatchObject({ id: 'pigmentacao', componentes: ['PIGMENTACAO'], descricao: 'Barba' });
    expect(await db.codigosServicosAtivos()).toContain('PIGMENTACAO');
    await expect(db.salvarServicoAdmin({ nome: 'pigmentaçao', precoCentavos: 1, duracaoMin: 30, ativo: true })).rejects.toThrow(/Já existe/);

    const data = proximoDiaUtil();
    const { agendamento } = await agendar({ ...base, data, hora: '09:30', servicos: ['PIGMENTACAO'] });
    expect(agendamento.valorCentavos).toBe(4000);

    // Renomear mantém o código (histórico preservado); desativar tira do site.
    const editado = await db.salvarServicoAdmin({ id: s.id, nome: 'Pigmentação de barba', precoCentavos: 4500, duracaoMin: 30, ativo: false });
    expect(editado.componentes).toEqual(['PIGMENTACAO']);
    await expect(agendar({ ...base, data, hora: '13:00', servicos: ['PIGMENTACAO'] })).rejects.toThrow(/não está disponível/);
  });

  it('combo com preço próprio e validação', async () => {
    const combo = await db.salvarServicoAdmin({ nome: 'Barba + Sobrancelha', precoCentavos: 4000, duracaoMin: 45, ativo: true, combo: ['BARBA', 'SOBRANCELHA'] });
    expect(combo.componentes).toEqual(['BARBA', 'SOBRANCELHA']);
    const data = proximoDiaUtil();
    const { agendamento } = await agendar({ ...base, data, hora: '09:30', servicos: ['BARBA', 'SOBRANCELHA'] });
    expect(agendamento.valorCentavos).toBe(4000);
    await expect(db.salvarServicoAdmin({ nome: 'Dup', precoCentavos: 1, duracaoMin: 30, ativo: true, combo: ['CABELO', 'BARBA'] })).rejects.toThrow(/Já existe o combo/);
    await expect(db.salvarServicoAdmin({ nome: 'X', precoCentavos: 1, duracaoMin: 30, ativo: true, combo: ['CABELO'] })).rejects.toThrow();
  });
});

describe('planos criados no admin', () => {
  it('cria, edita, desativa e reativa plano', async () => {
    const p = await db.salvarPlano({
      nome: 'Platina',
      descricao: 'Tudo incluso',
      precoCentavos: 15000,
      creditosPorCiclo: 5,
      servicos: ['CABELO', 'BARBA'],
      cor: '#e5e4e2',
      ativo: true,
    });
    expect(p).toMatchObject({ id: 'PLATINA', cor: '#E5E4E2', ativo: true });
    const r = await contratarPlano({ nome: 'Ana', whatsapp: '33988881111', planoId: 'PLATINA' });
    expect(r.assinatura.valorCentavos).toBe(15000);
    expect((await db.aprovarAssinatura(r.assinatura.id)).creditosRestantes).toBe(5);

    await db.salvarPlano({ ...p, ativo: false });
    expect((await db.listarPlanosAtivos()).map((x) => x.id)).not.toContain('PLATINA');
    await expect(contratarPlano({ nome: 'Leo', whatsapp: '33977771111', planoId: 'PLATINA' })).rejects.toThrow(/não está disponível/);
    // Assinante atual continua reconhecido.
    expect(await db.getAssinaturaAtivaPorWhatsapp('33988881111')).toBeDefined();

    await expect(db.salvarPlano({ ...p, servicos: ['INEXISTENTE'] })).rejects.toThrow(/desconhecido/);
    await expect(db.salvarPlano({ ...p, id: undefined, creditosPorCiclo: 0 })).rejects.toThrow();
    // Nome repetido gera código único.
    expect((await db.salvarPlano({ ...p, id: undefined })).id).toBe('PLATINA_2');
  });
});

describe('grade semanal editável', () => {
  it('valida abertura/fechamento e almoço', async () => {
    const grade = structuredClone(GRADE_PADRAO);
    grade[1] = { aberto: true, abertura: '18:00', fechamento: '08:00' };
    await expect(db.salvarConfiguracoes({ grade })).rejects.toThrow(/abertura/);
    grade[1] = { aberto: true, abertura: '08:00', fechamento: '18:00', intervaloInicio: '19:00', intervaloFim: '20:00' };
    await expect(db.salvarConfiguracoes({ grade })).rejects.toThrow(/almoço/);
    grade[1] = { aberto: true, abertura: '07:00', fechamento: '18:00' };
    await db.salvarConfiguracoes({ grade, duracaoSlotMin: 30, nomeBarbearia: 'Cout Barber' });
    expect(await db.getNomeBarbearia()).toBe('Cout Barber');
    expect(await db.getNomeRecebedorPix()).toBe('COUT BARBER');
    await expect(db.salvarConfiguracoes({ duracaoSlotMin: 5 })).rejects.toThrow(/Intervalo/);
  });
});
