'use client';

import { horaParaMinutos } from '@/lib/datetime';
import type { Turno } from '@/lib/config';

/** Grade de horários livres agrupada por turno (botões grandes). */
export function SlotGrid({
  horarios,
  turnos,
  selecionado,
  onSelect,
}: {
  horarios: string[];
  turnos: Turno[];
  selecionado: string;
  onSelect: (hora: string) => void;
}) {
  if (horarios.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-white/10 px-4 py-8 text-center text-sm text-neutral-400">
        Nenhum horário livre nesta data. Escolha outro dia.
      </p>
    );
  }

  const grupos = turnos
    .map((t) => ({
      nome: t.nome,
      horas: horarios.filter((h) => {
        const m = horaParaMinutos(h);
        return m >= horaParaMinutos(t.inicio) && m < horaParaMinutos(t.fim);
      }),
    }))
    .filter((g) => g.horas.length > 0);
  const agrupados = new Set(grupos.flatMap((g) => g.horas));
  const outros = horarios.filter((h) => !agrupados.has(h));
  if (outros.length) grupos.push({ nome: 'Outros horários', horas: outros });

  return (
    <div role="radiogroup" aria-label="Escolha o horário" className="space-y-5">
      {grupos.map((g) => (
        <div key={g.nome}>
          <p className="mb-2 text-sm font-medium text-neutral-400">{g.nome}</p>
          <div className="grid grid-cols-3 gap-2 min-[400px]:grid-cols-4">
            {g.horas.map((h) => {
              const ativo = h === selecionado;
              return (
                <button
                  key={h}
                  type="button"
                  role="radio"
                  aria-checked={ativo}
                  onClick={() => onSelect(h)}
                  className={`h-12 rounded-xl border text-base font-semibold tabular-nums transition active:scale-95 ${
                    ativo
                      ? 'border-cout-gold bg-cout-gold text-black'
                      : 'border-white/10 bg-cout-graphite text-neutral-100 hover:border-cout-gold/60'
                  }`}
                >
                  {h}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
