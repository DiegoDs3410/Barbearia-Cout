/**
 * Motor de horários (CLAUDE.md §4.8).
 *
 * - calcularSlots(): função PURA — recebe todos os dados e devolve os slots.
 *   Use em testes e no servidor (revalidação ao criar agendamento).
 * - Leitura do banco + chamada: getAvailableSlots() em src/services/agenda.ts.
 *
 * Status de cada slot (precedência de exibição):
 *   1. 'ocupado'      → há agendamento AGENDADO/CONCLUIDO (sempre visível,
 *                       mesmo se depois alguém bloqueou o horário)
 *   2. 'bloqueado'    → bloqueio de dia/turno/horário, OU horário no passado
 *                       / dentro da antecedência mínima (motivo = 'passado')
 *   3. 'cliente_fixo' → ocorrência de cliente fixo sem exceção na data
 *   4. 'livre'
 * Slots fora da grade padrão (fechado / intervalo) não são retornados.
 */
import { agoraNaBarbearia, diaDaSemana, horaParaMinutos, minutosParaHora } from '@/lib/datetime';
import type {
  Agendamento,
  Bloqueio,
  ClienteFixo,
  Configuracoes,
  FixoExcecao,
} from '@/types/models';

export type SlotStatus = 'livre' | 'ocupado' | 'cliente_fixo' | 'bloqueado';
export type MotivoBloqueioSlot = 'DIA' | 'TURNO' | 'HORARIO' | 'passado';

export interface Slot {
  /** "HH:mm" */
  hora: string;
  /** "HH:mm" (fim do slot) */
  fim: string;
  status: SlotStatus;
  disponivel: boolean;
  /** Só quando status = 'bloqueado'. */
  motivo?: MotivoBloqueioSlot;
  bloqueioId?: string;
  /** Só quando status = 'ocupado'. Uso interno/admin — não exibir nomes na agenda pública. */
  agendamentoId?: string;
  /** Só quando status = 'cliente_fixo'. Uso interno/admin. */
  clienteFixoId?: string;
}

export interface DadosAgenda {
  config: Pick<Configuracoes, 'grade' | 'duracaoSlotMin' | 'antecedenciaMinimaMin' | 'turnos'>;
  bloqueios: Bloqueio[];
  clientesFixos: ClienteFixo[];
  excecoes: FixoExcecao[];
  agendamentos: Agendamento[];
  /** Instante de referência para "passado" (padrão: agora). */
  agora?: Date;
}

const STATUS_QUE_OCUPAM: Agendamento['status'][] = ['AGENDADO', 'CONCLUIDO'];

function sobrepoe(aIni: number, aFim: number, bIni: number, bFim: number): boolean {
  return aIni < bFim && bIni < aFim;
}

/** Horários de início da grade do dia (sem considerar bloqueios etc.). */
export function gerarHorariosDaGrade(data: string, config: DadosAgenda['config']): { ini: number; fim: number }[] {
  const grade = config.grade[diaDaSemana(data)];
  if (!grade?.aberto) return [];
  const dur = config.duracaoSlotMin;
  if (!(dur > 0)) throw new Error('Duração do slot inválida');

  const abertura = horaParaMinutos(grade.abertura);
  const fechamento = horaParaMinutos(grade.fechamento);
  const intIni = grade.intervaloInicio ? horaParaMinutos(grade.intervaloInicio) : null;
  const intFim = grade.intervaloFim ? horaParaMinutos(grade.intervaloFim) : null;

  const slots: { ini: number; fim: number }[] = [];
  let t = abertura;
  while (t + dur <= fechamento) {
    if (intIni !== null && intFim !== null && sobrepoe(t, t + dur, intIni, intFim)) {
      t = intFim; // recomeça a contagem logo após o intervalo
      continue;
    }
    slots.push({ ini: t, fim: t + dur });
    t += dur;
  }
  return slots;
}

function bloqueioCobre(b: Bloqueio, ini: number, fim: number, config: DadosAgenda['config']): boolean {
  switch (b.tipo) {
    case 'DIA':
      return true;
    case 'TURNO': {
      const turno = config.turnos.find((t) => t.id === b.turno);
      if (!turno) return false;
      // Slot pertence ao turno em que COMEÇA.
      return ini >= horaParaMinutos(turno.inicio) && ini < horaParaMinutos(turno.fim);
    }
    case 'HORARIO':
      return (b.horarios ?? []).some((h) => {
        const hIni = horaParaMinutos(h);
        return sobrepoe(ini, fim, hIni, hIni + config.duracaoSlotMin);
      });
  }
}

/** Função pura: calcula todos os slots do dia com seus status. */
export function calcularSlots(data: string, dados: DadosAgenda): Slot[] {
  const { config } = dados;
  const dur = config.duracaoSlotMin;
  const dow = diaDaSemana(data);
  const agora = agoraNaBarbearia(dados.agora ?? new Date());

  const bloqueiosDia = dados.bloqueios.filter((b) => b.data === data);
  const agendamentosDia = dados.agendamentos.filter(
    (a) => a.data === data && STATUS_QUE_OCUPAM.includes(a.status),
  );
  const liberados = new Set(
    dados.excecoes.filter((e) => e.data === data).map((e) => e.clienteFixoId),
  );
  const fixosDia = dados.clientesFixos.filter(
    (f) => f.ativo && f.diaSemana === dow && !liberados.has(f.id),
  );

  return gerarHorariosDaGrade(data, config).map(({ ini, fim }): Slot => {
    const base = { hora: minutosParaHora(ini), fim: minutosParaHora(fim) };

    const ag = agendamentosDia.find((a) => {
      const aIni = horaParaMinutos(a.hora);
      return sobrepoe(ini, fim, aIni, aIni + (a.duracaoMin || dur));
    });
    if (ag) return { ...base, status: 'ocupado', disponivel: false, agendamentoId: ag.id };

    const blq = bloqueiosDia.find((b) => bloqueioCobre(b, ini, fim, config));
    if (blq) return { ...base, status: 'bloqueado', disponivel: false, motivo: blq.tipo, bloqueioId: blq.id };

    const passado =
      data < agora.data || (data === agora.data && ini < agora.minutos + config.antecedenciaMinimaMin);
    if (passado) return { ...base, status: 'bloqueado', disponivel: false, motivo: 'passado' };

    const fixo = fixosDia.find((f) => {
      const fIni = horaParaMinutos(f.hora);
      return sobrepoe(ini, fim, fIni, fIni + dur);
    });
    if (fixo) return { ...base, status: 'cliente_fixo', disponivel: false, clienteFixoId: fixo.id };

    return { ...base, status: 'livre', disponivel: true };
  });
}

/** Quantos slots consecutivos um atendimento de `duracaoMin` ocupa (mínimo 1). */
export function slotsNecessarios(duracaoMin: number, duracaoSlotMin: number): number {
  return Math.max(1, Math.ceil(duracaoMin / duracaoSlotMin));
}

/**
 * Horários de início em que cabe um atendimento que ocupa `qtd` slots:
 * `qtd` slots livres e contíguos (sem atravessar o almoço ou o fechamento).
 */
export function iniciosDisponiveis(slots: Slot[], qtd: number): Slot[] {
  return slots.filter((s, i) => {
    for (let k = 0; k < qtd; k++) {
      const atual = slots[i + k];
      if (!atual?.disponivel) return false;
      if (k > 0 && slots[i + k - 1].fim !== atual.hora) return false;
    }
    return true;
  });
}

/** O horário está livre para `qtdSlots` slots? (revalidação antes de gravar) */
export function slotDisponivel(data: string, hora: string, dados: DadosAgenda, qtdSlots = 1): boolean {
  return iniciosDisponiveis(calcularSlots(data, dados), qtdSlots).some((s) => s.hora === hora);
}
