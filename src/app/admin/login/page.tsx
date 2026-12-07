import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { LoginForm } from '@/components/admin/LoginForm';
import { Logo } from '@/components/ui/Logo';
import { adminAutenticado } from '@/lib/auth';
import { nomeBarbeariaCache } from '@/services/marca';

export async function generateMetadata(): Promise<Metadata> {
  return { title: `Área do barbeiro — ${await nomeBarbeariaCache()}`, robots: { index: false, follow: false } };
}

/** Já logado → vai direto ao painel (cookie lido atrás de <Suspense>). */
async function RedirecionaSeLogado() {
  if (await adminAutenticado()) redirect('/admin');
  return null;
}

export default async function LoginPage() {
  const nome = await nomeBarbeariaCache();
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <Logo size={88} priority />
          <p className="mt-4 text-xs font-semibold tracking-[0.2em] text-cout-gold uppercase">Área do barbeiro</p>
          <h1 className="mt-1 text-2xl font-bold break-words">{nome}</h1>
        </div>
        <LoginForm />
        <Suspense fallback={null}>
          <RedirecionaSeLogado />
        </Suspense>
      </div>
    </main>
  );
}
