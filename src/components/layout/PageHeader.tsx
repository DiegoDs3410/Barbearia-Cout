import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { Logo } from '@/components/ui/Logo';
import { BARBEARIA } from '@/lib/config';

/** Cabeçalho compacto das páginas internas. */
export function PageHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-white/5 bg-cout-black/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-3xl items-center gap-2 px-2">
        <Link
          href="/"
          aria-label="Voltar para o início"
          className="flex size-11 items-center justify-center rounded-full text-neutral-300 hover:bg-white/5"
        >
          <ChevronLeft className="size-6" aria-hidden />
        </Link>
        <Link href="/" className="flex min-h-11 items-center gap-2">
          <Logo size={36} />
          <span className="font-bold text-cout-gold">{BARBEARIA.nome}</span>
        </Link>
      </div>
    </header>
  );
}
