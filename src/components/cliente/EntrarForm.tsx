'use client';

import { AlertCircle, Gem, KeyRound, Phone, User } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useActionState, useState } from 'react';
import { entrarCliente, entrarClienteVip, type EstadoEntrar } from '@/app/entrar/actions';
import { btnPrimary, card, input, label } from '@/components/ui/styles';
import { mascararTelefone } from '@/lib/phone';

export function EntrarForm() {
  const [modoVip, setModoVip] = useState(false);
  const volta = useSearchParams().get('volta') ?? '/';

  return (
    <div>
      {modoVip ? <FormVip volta={volta} /> : <FormCliente volta={volta} />}
      <button
        type="button"
        onClick={() => setModoVip((v) => !v)}
        className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 text-sm text-neutral-400 hover:text-cout-gold"
      >
        {modoVip ? (
          'Voltar para o login com nome e WhatsApp'
        ) : (
          <>
            <Gem className="size-4" aria-hidden /> Já sou cliente VIP
          </>
        )}
      </button>
    </div>
  );
}

function Erro({ estado }: { estado: EstadoEntrar }) {
  if (!estado.erro) return null;
  return (
    <p role="alert" className="flex items-center gap-2 text-sm text-red-400">
      <AlertCircle className="size-4 shrink-0" aria-hidden /> {estado.erro}
    </p>
  );
}

function FormCliente({ volta }: { volta: string }) {
  const [estado, acao, pendente] = useActionState<EstadoEntrar, FormData>(entrarCliente, {});
  const [telefone, setTelefone] = useState('');

  return (
    <form action={acao} className={`${card} space-y-5 p-5`}>
      <input type="hidden" name="volta" value={volta} />
      <div>
        <label htmlFor="entrar-nome" className={label}>
          Seu nome
        </label>
        <div className="relative">
          <User className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-neutral-500" aria-hidden />
          <input
            id="entrar-nome"
            name="nome"
            className={`${input} pl-12`}
            autoComplete="name"
            placeholder="Nome e sobrenome"
            maxLength={80}
            required
            autoFocus
          />
        </div>
      </div>
      <div>
        <label htmlFor="entrar-whats" className={label}>
          WhatsApp com DDD
        </label>
        <div className="relative">
          <Phone className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-neutral-500" aria-hidden />
          <input
            id="entrar-whats"
            name="whatsapp"
            className={`${input} pl-12 text-lg tracking-wide`}
            value={telefone}
            onChange={(e) => setTelefone(mascararTelefone(e.target.value))}
            inputMode="tel"
            autoComplete="tel-national"
            placeholder="(33) 99999-9999"
            required
          />
        </div>
      </div>
      <Erro estado={estado} />
      <button type="submit" disabled={pendente} className={btnPrimary}>
        {pendente ? 'Entrando…' : 'Entrar'}
      </button>
    </form>
  );
}

function FormVip({ volta }: { volta: string }) {
  const [estado, acao, pendente] = useActionState<EstadoEntrar, FormData>(entrarClienteVip, {});

  return (
    <form action={acao} className={`${card} space-y-5 border-cout-gold/40 p-5`}>
      <input type="hidden" name="volta" value={volta} />
      <div className="flex items-center gap-2 text-cout-gold">
        <Gem className="size-5" aria-hidden />
        <p className="font-semibold">Área do cliente VIP</p>
      </div>
      <div>
        <label htmlFor="entrar-codigo" className={label}>
          Seu código VIP
        </label>
        <div className="relative">
          <KeyRound className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-neutral-500" aria-hidden />
          <input
            id="entrar-codigo"
            name="codigo"
            className={`${input} pl-12 font-mono text-lg tracking-widest uppercase`}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="VIP-XXXXXX"
            maxLength={20}
            required
            autoFocus
          />
        </div>
        <p className="mt-2 text-xs text-neutral-500">O código é passado pelo barbeiro.</p>
      </div>
      <Erro estado={estado} />
      <button type="submit" disabled={pendente} className={btnPrimary}>
        {pendente ? 'Conferindo…' : 'Entrar como VIP'}
      </button>
    </form>
  );
}
