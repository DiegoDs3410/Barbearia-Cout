'use client';

import { AlertCircle, Phone, User } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useActionState, useState } from 'react';
import { entrarCliente, type EstadoEntrar } from '@/app/entrar/actions';
import { btnPrimary, card, input, label } from '@/components/ui/styles';
import { mascararTelefone } from '@/lib/phone';

export function EntrarForm() {
  const [estado, acao, pendente] = useActionState<EstadoEntrar, FormData>(entrarCliente, {});
  const [telefone, setTelefone] = useState('');
  const volta = useSearchParams().get('volta') ?? '/';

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
      {estado.erro && (
        <p role="alert" className="flex items-center gap-2 text-sm text-red-400">
          <AlertCircle className="size-4 shrink-0" aria-hidden /> {estado.erro}
        </p>
      )}
      <button type="submit" disabled={pendente} className={btnPrimary}>
        {pendente ? 'Entrando…' : 'Entrar'}
      </button>
    </form>
  );
}
