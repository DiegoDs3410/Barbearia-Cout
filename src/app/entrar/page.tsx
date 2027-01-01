import type { Metadata } from 'next';
import { Suspense } from 'react';
import { EntrarForm } from '@/components/cliente/EntrarForm';
import { Logo } from '@/components/ui/Logo';
import { BARBEARIA } from '@/lib/config';
import { nomeBarbeariaCache } from '@/services/marca';

export async function generateMetadata(): Promise<Metadata> {
  return { title: `Entrar — ${await nomeBarbeariaCache()}`, robots: { index: false, follow: false } };
}

export default async function EntrarPage() {
  const nome = await nomeBarbeariaCache();
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <Logo size={120} priority />
          <h1 className="mt-4 text-2xl font-bold break-words">{nome}</h1>
          <p className="mt-1 text-neutral-400">{BARBEARIA.slogan}</p>
          <p className="mt-6 text-sm text-neutral-300">Para começar, diga seu nome e seu WhatsApp.</p>
        </div>
        {/* useSearchParams (parâmetro ?volta=) precisa de Suspense. */}
        <Suspense fallback={<div className="h-72 animate-pulse rounded-2xl bg-cout-graphite" />}>
          <EntrarForm />
        </Suspense>
      </div>
    </main>
  );
}
