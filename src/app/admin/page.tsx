import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { AdminPainel } from '@/components/admin/AdminPainel';
import { BARBEARIA } from '@/lib/config';
import { adminAutenticado } from '@/lib/auth';

export const metadata: Metadata = {
  title: `Painel — ${BARBEARIA.nome}`,
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  // Cache Components: a leitura do cookie de sessão fica atrás de <Suspense>.
  return (
    <Suspense fallback={<Carregando />}>
      <PainelProtegido />
    </Suspense>
  );
}

async function PainelProtegido() {
  if (!(await adminAutenticado())) redirect('/admin/login');
  return <AdminPainel />;
}

function Carregando() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-3 px-4 pt-20" aria-busy="true" aria-label="Carregando">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-20 animate-pulse rounded-2xl bg-cout-graphite" />
      ))}
    </div>
  );
}
