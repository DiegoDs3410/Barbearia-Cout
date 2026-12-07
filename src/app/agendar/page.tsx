import type { Metadata } from 'next';
import { AgendarFlow } from '@/components/agenda/AgendarFlow';
import { PageHeader } from '@/components/layout/PageHeader';
import { nomeBarbeariaCache } from '@/services/marca';

export async function generateMetadata(): Promise<Metadata> {
  const nome = await nomeBarbeariaCache();
  return { title: `Agendar Horário — ${nome}`, description: `Escolha o serviço, o dia e o horário na ${nome}.` };
}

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
