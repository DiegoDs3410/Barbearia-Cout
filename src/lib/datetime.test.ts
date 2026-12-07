import { describe, expect, it } from 'vitest';
import { inicioDaSemana, semanaDe } from './datetime';

describe('semana de segunda a domingo', () => {
  it.each([
    ['2027-01-04', '2027-01-04'], // segunda
    ['2027-01-06', '2027-01-04'], // quarta
    ['2027-01-09', '2027-01-04'], // sábado
    ['2027-01-10', '2027-01-04'], // domingo → segunda anterior
    ['2027-01-11', '2027-01-11'], // segunda seguinte
    ['2027-03-01', '2027-03-01'], // virada de mês
    ['2026-01-01', '2025-12-29'], // virada de ano (quinta)
  ])('%s começa em %s', (data, segunda) => {
    expect(inicioDaSemana(data)).toBe(segunda);
  });

  it('semanaDe cobre segunda a domingo', () => {
    expect(semanaDe('2027-01-07')).toEqual({ de: '2027-01-04', ate: '2027-01-10' });
  });
});
