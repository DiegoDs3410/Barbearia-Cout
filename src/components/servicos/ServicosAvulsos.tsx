'use client';

import { Clock, Scissors } from 'lucide-react';
import { card, eyebrow, sectionTitle } from '@/components/ui/styles';
import { useDadosPublicos } from '@/components/useDadosPublicos';
import { formatarBRL } from '@/lib/money';

/** Lista de serviços avulsos (preços editáveis no /admin). */
export function ServicosAvulsos() {
  const publicos = useDadosPublicos();
  const servicos = publicos.estado === 'ok' ? publicos.dados.servicos : [];

  return (
    <section aria-labelledby="servicos-titulo">
      <div className="mb-6 text-center">
        <p className={eyebrow}>Sem assinatura</p>
        <h2 id="servicos-titulo" className={`${sectionTitle} mt-2`}>
          Serviços Avulsos
        </h2>
      </div>

      <ul className={`${card} divide-y divide-white/5`}>
        {publicos.estado === 'carregando' &&
          Array.from({ length: 5 }, (_, i) => (
            <li key={i} className="h-[72px] animate-pulse px-4 py-4">
              <div className="h-4 w-1/2 rounded bg-white/5" />
            </li>
          ))}
        {servicos.map((s) => (
          <li key={s.id} className="flex items-center gap-3 px-4 py-4">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-cout-gold/10 text-cout-gold">
              <Scissors className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-medium break-words text-neutral-100">{s.nome}</p>
              {s.descricao && <p className="text-xs break-words text-neutral-400">{s.descricao}</p>}
              <p className="flex items-center gap-1 text-xs text-neutral-500">
                <Clock className="size-3.5" aria-hidden /> {s.duracaoMin} min
              </p>
            </div>
            <p className="shrink-0 font-semibold text-cout-gold">{formatarBRL(s.precoCentavos)}</p>
          </li>
        ))}
        {publicos.estado === 'erro' && (
          <li className="px-4 py-4 text-center text-sm text-red-300">
            Não foi possível carregar os preços.{' '}
            <button type="button" onClick={publicos.tentarDeNovo} className="min-h-11 font-semibold text-cout-gold underline">
              Tentar de novo
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}
