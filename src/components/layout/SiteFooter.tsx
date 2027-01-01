import Link from 'next/link';
import { sairCliente } from '@/app/entrar/actions';
import { BARBEARIA } from '@/lib/config';
import { nomeBarbeariaCache } from '@/services/marca';
import { WhatsappBarbeariaLink } from './WhatsappBarbeariaLink';

export async function SiteFooter() {
  const nome = await nomeBarbeariaCache();
  return (
    <footer className="mt-auto border-t border-white/5 px-4 py-8 text-center text-sm text-neutral-500">
      <p className="font-medium text-neutral-400">{nome}</p>
      <p className="mt-1">{BARBEARIA.slogan}</p>
      <WhatsappBarbeariaLink
        mensagem={`Olá! Vim pelo site da ${nome}.`}
        className="mt-3 inline-flex min-h-11 items-center text-cout-gold hover:underline"
      >
        Fale conosco no WhatsApp
      </WhatsappBarbeariaLink>
      <form action={sairCliente} className="mt-2">
        <button type="submit" className="inline-flex min-h-11 items-center text-xs text-neutral-500 hover:text-neutral-300">
          Sair (trocar nome ou WhatsApp)
        </button>
      </form>
      <div className="mt-2">
        <Link href="/admin" className="inline-flex min-h-11 items-center text-xs text-neutral-600 hover:text-neutral-400">
          Área do barbeiro
        </Link>
      </div>
    </footer>
  );
}
