import { CalendarDays } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/layout/PageHeader';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { FormCodigo } from '@/components/cliente/FormCodigo';
import { PlanosSection } from '@/components/planos/PlanosSection';
import { btnSecondary, eyebrow, sectionTitle } from '@/components/ui/styles';
import { nomeBarbeariaCache } from '@/services/marca';

export async function generateMetadata(): Promise<Metadata> {
  const nome = await nomeBarbeariaCache();
  return { title: `Planos Mensais — ${nome}`, description: `Assine um plano mensal da ${nome}.` };
}

export default function PlanosPage() {
  return (
    <>
      <PageHeader />
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <div className="mb-6 text-center">
          <p className={eyebrow}>Assinatura</p>
          <h1 className={`${sectionTitle} mt-2`}>Planos Mensais</h1>
          <p className="mt-2 text-sm text-neutral-400">
            Escolha o plano e envie o pedido ao barbeiro. Quando ele ativar, você recebe um código para liberar o plano
            aqui no site.
          </p>
        </div>
        <PlanosSection titulo={false} />
        <div id="codigo" className="mx-auto mt-10 max-w-md scroll-mt-20">
          <h2 className="mb-3 text-lg font-bold">Tenho o código do plano</h2>
          <FormCodigo volta="/agendar" titulo="Código do plano (PLANO-XXXXXX)" />
        </div>
        <div className="mx-auto mt-6 max-w-md">
          <Link href="/agendar" className={btnSecondary}>
            <CalendarDays className="size-5" aria-hidden /> Já sou assinante — agendar
          </Link>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
