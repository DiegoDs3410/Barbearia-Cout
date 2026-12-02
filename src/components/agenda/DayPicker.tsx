'use client';

import { formatarData } from '@/lib/datetime';

export interface DiaOpcao {
  data: string;
  fechado: boolean;
  vagas: number;
}

/** Faixa horizontal de dias (rolagem só dentro do componente, com snap). */
export function DayPicker({
  dias,
  selecionado,
  onSelect,
}: {
  dias: DiaOpcao[];
  selecionado: string;
  onSelect: (data: string) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Escolha a data"
      className="-mx-4 flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {dias.map((d) => {
        const ativo = d.data === selecionado;
        const indisponivel = d.fechado || d.vagas === 0;
        const semana = formatarData(d.data, { weekday: 'short' }).replace('.', '');
        const dia = formatarData(d.data, { day: '2-digit' });
        const mes = formatarData(d.data, { month: 'short' }).replace('.', '');
        return (
          <button
            key={d.data}
            type="button"
            role="radio"
            aria-checked={ativo}
            aria-label={`${formatarData(d.data, { weekday: 'long', day: '2-digit', month: 'long' })}${
              d.fechado ? ', fechado' : d.vagas === 0 ? ', sem vagas' : `, ${d.vagas} horários livres`
            }`}
            disabled={indisponivel}
            onClick={() => onSelect(d.data)}
            className={`flex h-[88px] w-16 shrink-0 snap-start flex-col items-center justify-center rounded-2xl border text-center transition ${
              ativo
                ? 'border-cout-gold bg-cout-gold text-black'
                : 'border-white/10 bg-cout-graphite text-neutral-200 hover:border-cout-gold/50'
            } disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:border-white/10`}
          >
            <span className={`text-[11px] font-medium uppercase ${ativo ? 'text-black/70' : 'text-neutral-400'}`}>
              {semana}
            </span>
            <span className="text-xl leading-tight font-bold">{dia}</span>
            <span className={`text-[11px] ${ativo ? 'text-black/70' : 'text-neutral-500'}`}>
              {d.fechado ? 'fechado' : d.vagas === 0 ? 'lotado' : mes}
            </span>
          </button>
        );
      })}
    </div>
  );
}
