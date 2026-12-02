import { describe, expect, it } from 'vitest';
import { DURACAO_SLOT_PADRAO_MIN, TURNOS_PADRAO } from '@/lib/config';
import { GRADE_PADRAO } from '@/lib/padroes';
import type { Agendamento, Bloqueio, ClienteFixo } from '@/types/models';
import { calcularSlots, type DadosAgenda } from './schedule';

// 2027-01-08 é uma sexta-feira; "agora" = 2027-01-07 10:00 em São Paulo (13:00 UTC).
const SEXTA = '2027-01-08';
const AGORA = new Date('2027-01-07T13:00:00Z');

function dados(parcial: Partial<DadosAgenda> = {}): DadosAgenda {
  return {
    config: {
      grade: structuredClone(GRADE_PADRAO),
      duracaoSlotMin: 30,
      antecedenciaMinimaMin: 60,
      turnos: TURNOS_PADRAO.map((t) => ({ ...t })),
    },
    bloqueios: [],
    clientesFixos: [],
    excecoes: [],
    agendamentos: [],
    agora: AGORA,
    ...parcial,
  };
}

const status = (slots: ReturnType<typeof calcularSlots>, hora: string) =>
  slots.find((s) => s.hora === hora)?.status;

const ag = (hora: string, extra: Partial<Agendamento> = {}): Agendamento => ({
  id: `ag-${hora}`, data: SEXTA, hora, duracaoMin: 30, nome: 'X', whatsapp: '5533900000000',
  servicos: ['CABELO'], valorCentavos: 3500, status: 'AGENDADO', creditoConsumido: false,
  criadoEm: '2027-01-01T00:00:00Z', ...extra,
});

const blq = (b: Partial<Bloqueio>): Bloqueio => ({
  id: 'b1', data: SEXTA, tipo: 'DIA', criadoEm: '2027-01-01T00:00:00Z', ...b,
});

const fixo: ClienteFixo = {
  id: 'f1', nome: 'Pedro', diaSemana: 5, hora: '20:00', ativo: true, criadoEm: '2027-01-01T00:00:00Z',
};

describe('calcularSlots', () => {
  it('gera a grade respeitando o intervalo de almoço', () => {
    const slots = calcularSlots(SEXTA, dados());
    expect(slots[0].hora).toBe('08:00');
    expect(slots.at(-1)?.hora).toBe('20:30');
    expect(slots.map((s) => s.hora)).not.toContain('12:00');
    expect(slots.map((s) => s.hora)).not.toContain('12:30');
    expect(slots.map((s) => s.hora)).toContain('13:00');
    expect(slots.every((s) => s.status === 'livre')).toBe(true);
  });

  it('grade padrão de 45 min: recomeça após o almoço e não ultrapassa o fechamento', () => {
    const d = dados();
    d.config.duracaoSlotMin = DURACAO_SLOT_PADRAO_MIN;
    expect(DURACAO_SLOT_PADRAO_MIN).toBe(45);
    expect(calcularSlots(SEXTA, d).map((s) => s.hora)).toEqual([
      '08:00', '08:45', '09:30', '10:15', '11:00',
      '13:00', '13:45', '14:30', '15:15', '16:00', '16:45', '17:30', '18:15', '19:00', '19:45',
    ]);
  });

  it('dia fechado (domingo) não tem slots', () => {
    expect(calcularSlots('2027-01-10', dados())).toEqual([]);
  });

  it('agendamento marca ocupado; cancelado libera', () => {
    const slots = calcularSlots(SEXTA, dados({ agendamentos: [ag('09:00'), ag('10:00', { status: 'CANCELADO' })] }));
    expect(status(slots, '09:00')).toBe('ocupado');
    expect(status(slots, '10:00')).toBe('livre');
  });

  it('bloqueio de dia inteiro', () => {
    const slots = calcularSlots(SEXTA, dados({ bloqueios: [blq({ tipo: 'DIA' })] }));
    expect(slots.every((s) => s.status === 'bloqueado' && s.motivo === 'DIA')).toBe(true);
  });

  it('bloqueio de turno (manhã) mantém a tarde aberta', () => {
    const slots = calcularSlots(SEXTA, dados({ bloqueios: [blq({ tipo: 'TURNO', turno: 'MANHA' })] }));
    expect(status(slots, '08:00')).toBe('bloqueado');
    expect(status(slots, '11:30')).toBe('bloqueado');
    expect(status(slots, '13:00')).toBe('livre');
  });

  it('bloqueio de horário avulso', () => {
    const slots = calcularSlots(SEXTA, dados({ bloqueios: [blq({ tipo: 'HORARIO', horarios: ['15:00'] })] }));
    expect(status(slots, '15:00')).toBe('bloqueado');
    expect(status(slots, '14:30')).toBe('livre');
    expect(status(slots, '15:30')).toBe('livre');
  });

  it('bloqueio de outra data não afeta', () => {
    const slots = calcularSlots(SEXTA, dados({ bloqueios: [blq({ data: '2027-01-09' })] }));
    expect(slots.every((s) => s.status === 'livre')).toBe(true);
  });

  it('cliente fixo bloqueia toda semana; exceção libera só naquela data', () => {
    const semExc = calcularSlots(SEXTA, dados({ clientesFixos: [fixo] }));
    expect(status(semExc, '20:00')).toBe('cliente_fixo');

    const comExc = calcularSlots(SEXTA, dados({
      clientesFixos: [fixo],
      excecoes: [{ id: 'e1', clienteFixoId: 'f1', data: SEXTA }],
    }));
    expect(status(comExc, '20:00')).toBe('livre');

    const semanaSeguinte = calcularSlots('2027-01-15', dados({
      clientesFixos: [fixo],
      excecoes: [{ id: 'e1', clienteFixoId: 'f1', data: SEXTA }],
    }));
    expect(status(semanaSeguinte, '20:00')).toBe('cliente_fixo');
  });

  it('cliente fixo inativo não bloqueia', () => {
    const slots = calcularSlots(SEXTA, dados({ clientesFixos: [{ ...fixo, ativo: false }] }));
    expect(status(slots, '20:00')).toBe('livre');
  });

  it('passado e antecedência mínima ficam bloqueados (fuso São Paulo)', () => {
    // agora = quinta 10:00 SP, antecedência 60 min → até 10:30 bloqueado.
    const slots = calcularSlots('2027-01-07', dados());
    expect(status(slots, '10:30')).toBe('bloqueado');
    expect(slots.find((s) => s.hora === '10:30')?.motivo).toBe('passado');
    expect(status(slots, '11:00')).toBe('livre');
    expect(calcularSlots('2027-01-06', dados()).every((s) => s.status === 'bloqueado')).toBe(true);
  });

  it('agendamento existente aparece como ocupado mesmo dentro de um bloqueio', () => {
    const slots = calcularSlots(SEXTA, dados({
      agendamentos: [ag('08:30')],
      bloqueios: [blq({ tipo: 'TURNO', turno: 'MANHA' })],
    }));
    expect(status(slots, '08:30')).toBe('ocupado');
    expect(status(slots, '09:00')).toBe('bloqueado');
  });

  it('slot de 40 min com agendamento antigo de 30 min ainda detecta sobreposição', () => {
    const d = dados({ agendamentos: [ag('08:30')] });
    d.config.duracaoSlotMin = 40;
    const slots = calcularSlots(SEXTA, d);
    expect(status(slots, '08:00')).toBe('ocupado'); // 08:00–08:40 cruza 08:30–09:00
    expect(status(slots, '08:40')).toBe('ocupado'); // 08:40–09:20 cruza 08:30–09:00
    expect(status(slots, '09:20')).toBe('livre');
  });
});
