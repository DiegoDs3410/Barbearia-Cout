import { BARBEARIA } from '@/lib/config';

/** "HH:mm" → minutos desde 00:00 */
export function horaParaMinutos(hora: string): number {
  const [h, m] = hora.split(':').map(Number);
  return h * 60 + m;
}

/** minutos desde 00:00 → "HH:mm" */
export function minutosParaHora(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

/** Dia da semana (0 = domingo) de uma data "YYYY-MM-DD", independente do fuso da máquina. */
export function diaDaSemana(data: string): number {
  const [y, m, d] = data.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Soma dias a uma data "YYYY-MM-DD". */
export function somarDias(data: string, dias: number): string {
  const [y, m, d] = data.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + dias)).toISOString().slice(0, 10);
}

/** Data e minutos atuais no fuso da barbearia (America/Sao_Paulo). */
export function agoraNaBarbearia(agora: Date = new Date()): { data: string; minutos: number } {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: BARBEARIA.timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(agora);
  const get = (t: string) => partes.find((p) => p.type === t)?.value ?? '00';
  return {
    data: `${get('year')}-${get('month')}-${get('day')}`,
    minutos: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

/** Data de hoje ("YYYY-MM-DD") no fuso da barbearia. */
export function hojeNaBarbearia(agora: Date = new Date()): string {
  return agoraNaBarbearia(agora).data;
}

/** Formata "YYYY-MM-DD" em pt-BR sem sofrer com o fuso da máquina. */
export function formatarData(data: string, opcoes: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit', year: 'numeric' }): string {
  const [y, m, d] = data.split('-').map(Number);
  return new Intl.DateTimeFormat('pt-BR', { ...opcoes, timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)));
}

/** "2027-01-08" → "sexta-feira, 08 de janeiro" */
export function formatarDataExtenso(data: string): string {
  return formatarData(data, { weekday: 'long', day: '2-digit', month: 'long' });
}

/** Data de calendário ("YYYY-MM-DD") de um instante ISO, no fuso da barbearia. */
export function dataNaBarbearia(iso: string): string {
  return agoraNaBarbearia(new Date(iso)).data;
}

/** Próxima data (a partir de `aPartirDe`, inclusive) que cai no dia da semana (0 = domingo). */
export function proximaOcorrenciaFixo(fixo: { diaSemana: number }, aPartirDe: string): string {
  let d = aPartirDe;
  for (let i = 0; i < 7 && diaDaSemana(d) !== fixo.diaSemana; i++) d = somarDias(d, 1);
  return d;
}

/** Segunda-feira da semana (seg–dom) da data "YYYY-MM-DD". */
export function inicioDaSemana(data: string): string {
  const dow = diaDaSemana(data);
  return somarDias(data, dow === 0 ? -6 : 1 - dow);
}

/** Semana (segunda a domingo) que contém a data. */
export function semanaDe(data: string): { de: string; ate: string } {
  const de = inicioDaSemana(data);
  return { de, ate: somarDias(de, 6) };
}
