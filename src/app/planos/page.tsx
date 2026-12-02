import { CalendarDays } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/layout/PageHeader';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { PlanosSection } from '@/components/planos/PlanosSection';
import { btnSecondary, eyebrow, sectionTitle } from '@/components/ui/styles';
import { BARBEARIA } from '@/lib/config';

export const metadata: Metadata = {
  title: `Planos Mensais — ${BARBEARIA.nome}`,
  description: 'Assine um plano mensal da Barbearia Cout e pague com Pix.',
};

export default function PlanosPage() {
  return (
    <>
      <PageHeader />
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <div className="mb-6 text-center">
          <p className={eyebrow}>Assinatura</p>
          <h1 className={`${sectionTitle} mt-2`}>Planos Mensais</h1>
          <p className="mt-2 text-sm text-neutral-400">
            Escolha o plano, pague no Pix e envie o comprovante. Liberado após a confirmação do barbeiro.
          </p>
        </div>
        <PlanosSection titulo={false} />
        <div className="mx-auto mt-10 max-w-md">
          <Link href="/agendar" className={btnSecondary}>
            <CalendarDays className="size-5" aria-hidden /> Já sou assinante — agendar
          </Link>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
