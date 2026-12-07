/**
 * Motor de horários (CLAUDE.md §4.8).
 *
 * - calcularSlots(): função PURA — recebe todos os dados e devolve os slots.
 *   Use em testes e no servidor (revalidação ao criar agendamento).
 * - Leitura do banco + chamada: getAvailableSlots() em src/services/agenda.ts.
 *
 * Slots: grade padrão do dia + horários extras abertos naquela data
 * (ex.: sábado 07:30 antes da abertura). Um extra que encostaria no próximo
 * slot é encurtado até o início dele.
 *
 * Status de cada slot (precedência de exibição):
 *   1. 'ocupado'      → há agendamento AGENDADO/CONCLUIDO ou PENDENTE_PAGAMENTO
 *                       ainda dentro da reserva (sempre visível, mesmo se
 *                       depois alguém bloqueou o horário)
 *   2. 'bloqueado'    → bloqueio de dia/turno/horário, OU horário no passado
 *                       / dentro da antecedência mínima (motivo = 'passado')
 *   3. 'cliente_fixo' → ocorrência de cliente fixo sem exceção na data
 *   4. 'livre'
 * Slots fora da grade padrão (fechado / intervalo) e sem extra não são retornados.
 */
import { agoraNaBarbearia, diaDaSemana, horaParaMinutos, minutosParaHora } from '@/lib/datetime';
import type {
  Agendamento,
  Bloqueio,
  ClienteFixo,
  Configuracoes,
  FixoExcecao,
  HorarioExtra,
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
  /** Horário extra aberto só nesta data. */
  extra?: boolean;
}

export interface DadosAgenda {
  config: Pick<Configuracoes, 'grade' | 'duracaoSlotMin' | 'antecedenciaMinimaMin' | 'turnos'>;
  bloqueios: Bloqueio[];
  clientesFixos: ClienteFixo[];
  excecoes: FixoExcecao[];
  agendamentos: Agendamento[];
  /** Horários extras (abertos só numa data). */
  extras?: HorarioExtra[];
  /** Instante de referência para "passado" (padrão: agora). */
  agora?: Date;
  /**
   * Instante real para a expiração das reservas aguardando Pix (padrão: agora).
   * Separado de `agora` porque o admin usa um `agora` antigo para ignorar "passado".
   */
  agoraReal?: Date;
}

/**
 * O agendamento segura o horário? AGENDADO/CONCLUIDO sempre; PENDENTE_PAGAMENTO
 * só enquanto a reserva não expirou.
 */
export function agendamentoOcupaHorario(a: Agendamento, agoraReal: Date = new Date()): boolean {
  if (a.status === 'AGENDADO' || a.status === 'CONCLUIDO') return true;
  if (a.status === 'PENDENTE_PAGAMENTO') return !a.expiraEm || Date.parse(a.expiraEm) > agoraReal.getTime();
  return false;
}

function sobrepoe(aIni: number, aFim: number, bIni: number, bFim: number): boolean {
  return aIni < bFim && bIni < aFim;
}

export interface IntervaloSlot {
  ini: number;
  fim: number;
  extra?: boolean;
}

/**
 * Horários de início do dia (sem considerar bloqueios etc.): grade padrão +
 * horários extras daquela data.
 */
export function gerarHorariosDaGrade(
  data: string,
  config: DadosAgenda['config'],
  extras: readonly HorarioExtra[] = [],
): IntervaloSlot[] {
  const dur = config.duracaoSlotMin;
  if (!(dur > 0)) throw new Error('Duração do slot inválida');
  const grade = slotsDaGradePadrao(data, config);

  // Extras que não caem dentro de um slot da grade.
  const candidatos = [...new Set(extras.filter((e) => e.data === data).map((e) => horaParaMinutos(e.hora)))]
    .filter((ini) => !grade.some((s) => ini >= s.ini && ini < s.fim))
    .sort((a, b) => a - b);
  if (candidatos.length === 0) return grade;

  const inicios = [...grade.map((s) => s.ini), ...candidatos];
  const novos = candidatos
    .map((ini): IntervaloSlot => {
      const proximo = Math.min(...inicios.filter((i) => i > ini), Infinity);
      return { ini, fim: Math.min(ini + dur, proximo, 24 * 60), extra: true };
    })
    .filter((s) => s.fim > s.ini);
  return [...grade, ...novos].sort((a, b) => a.ini - b.ini);
}

function slotsDaGradePadrao(data: string, config: DadosAgenda['config']): IntervaloSlot[] {
  const grade = config.grade[diaDaSemana(data)];
  if (!grade?.aberto) return [];
  const dur = config.duracaoSlotMin;

  const abertura = horaParaMinutos(grade.abertura);
  const fechamento = horaParaMinutos(grade.fechamento);
  const intIni = grade.intervaloInicio ? horaParaMinutos(grade.intervaloInicio) : null;
  const intFim = grade.intervaloFim ? horaParaMinutos(grade.intervaloFim) : null;

  const slots: IntervaloSlot[] = [];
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
  const agoraReal = dados.agoraReal ?? new Date();

  const bloqueiosDia = dados.bloqueios.filter((b) => b.data === data);
  const agendamentosDia = dados.agendamentos.filter(
    (a) => a.data === data && agendamentoOcupaHorario(a, agoraReal),
  );
  const liberados = new Set(
    dados.excecoes.filter((e) => e.data === data).map((e) => e.clienteFixoId),
  );
  const fixosDia = dados.clientesFixos.filter(
    (f) => f.ativo && f.diaSemana === dow && !liberados.has(f.id),
  );

  return gerarHorariosDaGrade(data, config, dados.extras).map(({ ini, fim, extra }): Slot => {
    const base = { hora: minutosParaHora(ini), fim: minutosParaHora(fim), ...(extra ? { extra: true } : {}) };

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

/**
 * Horários de início em que cabe um atendimento de `duracaoMin`: slots livres
 * e contíguos somando pelo menos essa duração. Considera slots encurtados
 * (horário extra encostado na grade).
 */
export function iniciosParaDuracao(slots: Slot[], duracaoMin: number): Slot[] {
  return slots.filter((_, i) => {
    let coberto = 0;
    for (let k = i; k < slots.length; k++) {
      const atual = slots[k];
      if (!atual.disponivel) return false;
      if (k > i && slots[k - 1].fim !== atual.hora) return false;
      coberto += horaParaMinutos(atual.fim) - horaParaMinutos(atual.hora);
      if (coberto >= duracaoMin) return true;
    }
    return false;
  });
}

/** O horário comporta um atendimento de `duracaoMin`? (revalidação antes de gravar) */
export function slotDisponivel(
  data: string,
  hora: string,
  dados: DadosAgenda,
  duracaoMin: number = dados.config.duracaoSlotMin,
): boolean {
  return iniciosParaDuracao(calcularSlots(data, dados), duracaoMin).some((s) => s.hora === hora);
}
