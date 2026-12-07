'use client';

import { Check, Crown, Gem } from 'lucide-react';
import { useState } from 'react';
import { PixModal } from '@/components/pix/PixModal';
import { eyebrow, sectionTitle } from '@/components/ui/styles';
import { useDadosPublicos } from '@/components/useDadosPublicos';
import { formatarBRL } from '@/lib/money';
import { nomeServico, PLANOS } from '@/lib/plans';
import type { Plano, ServicoAvulso } from '@/types/models';

/** Cards dos 4 planos + modal Pix. Usado na home e em /planos. */
export function PlanosSection({ titulo = true }: { titulo?: boolean }) {
  const [selecionado, setSelecionado] = useState<Plano | null>(null);
  // Preços editáveis no /admin (vêm do banco). Enquanto carrega, mostra os
  // planos oficiais com o botão desabilitado para não gerar Pix com preço antigo.
  const publicos = useDadosPublicos();
  const carregado = publicos.estado === 'ok';
  const planos = carregado ? publicos.dados.planos : PLANOS;
  const catalogo = carregado ? publicos.dados.servicos : [];

  return (
    <section id="planos" aria-labelledby={titulo ? 'planos-titulo' : undefined} className="scroll-mt-20">
      {titulo && (
        <div className="mb-6 text-center">
          <p className={eyebrow}>Assinatura</p>
          <h2 id="planos-titulo" className={`${sectionTitle} mt-2`}>
            Planos Mensais
          </h2>
          <p className="mt-2 text-sm text-neutral-400">Pague uma vez no Pix e use durante 30 dias.</p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {planos.map((plano) => (
          <PlanoCard key={plano.id} plano={plano} catalogo={catalogo} pronto={carregado} onAssinar={() => setSelecionado(plano)} />
        ))}
      </div>

      {publicos.estado === 'erro' && (
        <p role="alert" className="mt-4 text-center text-sm text-red-300">
          Não foi possível carregar os preços atualizados.{' '}
          <button type="button" onClick={publicos.tentarDeNovo} className="min-h-11 font-semibold text-cout-gold underline">
            Tentar de novo
          </button>
        </p>
      )}

      <p className="mt-4 text-center text-xs text-neutral-500">
        1 crédito = 1 atendimento. Créditos não acumulam para o mês seguinte.
      </p>

      <PixModal plano={selecionado} onClose={() => setSelecionado(null)} />
    </section>
  );
}

function PlanoCard({
  plano,
  catalogo,
  pronto,
  onAssinar,
}: {
  plano: Plano;
  catalogo: ServicoAvulso[];
  pronto: boolean;
  onAssinar: () => void;
}) {
  const Icone = plano.id === 'DIAMANTE' ? Gem : Crown;
  const porAtendimento = Math.round(plano.precoCentavos / plano.creditosPorCiclo);

  return (
    <article
      className="relative flex flex-col overflow-hidden rounded-2xl border bg-cout-graphite p-5"
      style={{ borderColor: `${plano.cor}66` }}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-24 opacity-20"
        style={{ background: `radial-gradient(120% 100% at 50% 0%, ${plano.cor}, transparent 70%)` }}
      />
      <div className="relative flex items-center justify-between gap-3">
        <h3 className="flex min-w-0 items-center gap-2 text-xl font-bold break-words" style={{ color: plano.cor }}>
          <Icone className="size-5 shrink-0" aria-hidden /> {plano.nome}
        </h3>
        <span
          className="shrink-0 rounded-full px-3 py-1 text-xs font-semibold text-black"
          style={{ backgroundColor: plano.cor }}
        >
          {plano.creditosPorCiclo}x/mês
        </span>
      </div>

      <p className="relative mt-4">
        <span className="text-3xl font-extrabold text-neutral-100">{formatarBRL(plano.precoCentavos)}</span>
        <span className="text-sm text-neutral-400"> /30 dias</span>
      </p>
      <p className="relative text-xs text-neutral-500">≈ {formatarBRL(porAtendimento)} por atendimento</p>
      {plano.descricao && <p className="relative mt-3 text-sm break-words text-neutral-300">{plano.descricao}</p>}

      <ul className="relative mt-4 flex-1 space-y-2 text-sm text-neutral-200">
        {plano.servicos.map((s) => (
          <li key={s} className="flex items-center gap-2">
            <Check className="size-4 shrink-0" style={{ color: plano.cor }} aria-hidden />
            {nomeServico(s, catalogo)}
          </li>
        ))}
        <li className="flex items-center gap-2">
          <Check className="size-4 shrink-0" style={{ color: plano.cor }} aria-hidden />
          {plano.creditosPorCiclo} atendimentos no ciclo (até 1 por semana)
        </li>
      </ul>

      <button
        type="button"
        onClick={onAssinar}
        disabled={!pronto}
        className="relative mt-5 flex h-12 w-full items-center justify-center rounded-xl font-semibold text-black transition hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
        style={{ backgroundColor: plano.cor }}
        aria-label={`Assinar Plano ${plano.nome}`}
      >
        Assinar Plano
      </button>
    </article>
  );
}
