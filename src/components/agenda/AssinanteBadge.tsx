import { Crown, Gem } from 'lucide-react';
import { formatarData } from '@/lib/datetime';
import type { InfoAssinante } from '@/services/agenda';

/** Selo do assinante: plano na cor dele, créditos restantes e vencimento. */
export function AssinanteBadge({ info, compacto = false }: { info: InfoAssinante; compacto?: boolean }) {
  const Icone = info.planoId === 'DIAMANTE' ? Gem : Crown;
  const semCredito = info.creditosRestantes <= 0;

  return (
    <div
      className="rounded-2xl border p-4"
      style={{ borderColor: `${info.cor}80`, background: `linear-gradient(135deg, ${info.cor}22, transparent 70%)` }}
    >
      <div className="flex items-center gap-3">
        <span
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-black"
          style={{ backgroundColor: info.cor }}
        >
          <Icone className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-neutral-400">Assinante</p>
          <p className="text-lg font-bold" style={{ color: info.cor }}>
            Plano {info.planoNome}
          </p>
        </div>
        <div className="ml-auto text-right">
          <p className={`text-2xl font-extrabold tabular-nums ${semCredito ? 'text-red-400' : 'text-neutral-100'}`}>
            {info.creditosRestantes}
            <span className="text-sm font-medium text-neutral-500">/{info.creditosPorCiclo}</span>
          </p>
          <p className="text-[11px] text-neutral-400">créditos</p>
        </div>
      </div>
      {!compacto && (
        <p className="mt-3 text-sm text-neutral-300">
          {semCredito
            ? 'Seus créditos deste ciclo acabaram — os serviços serão cobrados avulsos.'
            : `Restam ${info.creditosRestantes} ${info.creditosRestantes === 1 ? 'atendimento' : 'atendimentos'} no seu plano.`}{' '}
          <span className="text-neutral-500">Vence em {formatarData(info.venceEm)}.</span>
        </p>
      )}
    </div>
  );
}
