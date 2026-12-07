import { CalendarDays, Crown } from 'lucide-react';
import Link from 'next/link';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { PlanosSection } from '@/components/planos/PlanosSection';
import { ServicosAvulsos } from '@/components/servicos/ServicosAvulsos';
import { Logo } from '@/components/ui/Logo';
import { btnPrimary, btnSecondary } from '@/components/ui/styles';
import { BARBEARIA } from '@/lib/config';
import { nomeBarbeariaCache } from '@/services/marca';

export default async function Home() {
  const nome = await nomeBarbeariaCache();
  return (
    <>
      <header className="relative overflow-hidden px-4 pt-10 pb-12">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 mx-auto h-80 max-w-xl bg-[radial-gradient(closest-side,rgba(212,175,55,0.18),transparent)]"
        />
        <div className="relative mx-auto flex max-w-md flex-col items-center text-center">
          <Logo size={220} priority className="h-auto w-52 sm:w-60" />
          <h1 className="sr-only">{nome}</h1>
          <p className="mt-2 text-lg font-medium text-neutral-200">{BARBEARIA.slogan}</p>

          <div className="mt-8 flex w-full flex-col gap-3">
            <Link href="/agendar" className={`${btnPrimary} text-lg`}>
              <CalendarDays className="size-5" aria-hidden /> Agendar Horário
            </Link>
            <Link href="/planos" className={btnSecondary}>
              <Crown className="size-5" aria-hidden /> Ver Planos Mensais
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl space-y-16 px-4 pb-8">
        <PlanosSection />
        <ServicosAvulsos />
        <div className="mx-auto max-w-md">
          <Link href="/agendar" className={btnPrimary}>
            <CalendarDays className="size-5" aria-hidden /> Agendar Horário
          </Link>
        </div>
      </main>

      <SiteFooter />
    </>
  );
}
