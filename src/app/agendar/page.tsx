import type { Metadata } from 'next';
import { AgendarFlow } from '@/components/agenda/AgendarFlow';
import { PageHeader } from '@/components/layout/PageHeader';
import { BARBEARIA } from '@/lib/config';

export const metadata: Metadata = {
  title: `Agendar Horário — ${BARBEARIA.nome}`,
  description: 'Escolha o serviço, o dia e o horário na Barbearia Cout.',
};

export default function AgendarPage() {
  return (
    <>
      <PageHeader />
      <main className="w-full px-4 pt-6">
        <AgendarFlow />
      </main>
    </>
  );
}
