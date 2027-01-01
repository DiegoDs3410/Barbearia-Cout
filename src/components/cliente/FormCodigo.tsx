'use client';

import { KeyRound } from 'lucide-react';
import { useActionState } from 'react';
import { entrarComCodigo, type EstadoEntrar } from '@/app/entrar/actions';
import { btnPrimary, card, input, label } from '@/components/ui/styles';
import { Erro } from './Erro';

/** Campo do código que o barbeiro passa (VIP-XXXXXX ou PLANO-XXXXXX). */
export function FormCodigo({ volta, autoFocus = false, titulo = 'Seu código' }: { volta: string; autoFocus?: boolean; titulo?: string }) {
  const [estado, acao, pendente] = useActionState<EstadoEntrar, FormData>(entrarComCodigo, {});

  return (
    <form action={acao} className={`${card} space-y-4 border-cout-gold/40 p-5`}>
      <input type="hidden" name="volta" value={volta} />
      <div>
        <label htmlFor="entrar-codigo" className={label}>
          {titulo}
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
            placeholder="VIP-XXXXXX ou PLANO-XXXXXX"
            maxLength={20}
            required
            autoFocus={autoFocus}
          />
        </div>
        <p className="mt-2 text-xs text-neutral-500">O código é enviado pelo barbeiro no WhatsApp.</p>
      </div>
      <Erro estado={estado} />
      <button type="submit" disabled={pendente} className={btnPrimary}>
        {pendente ? 'Conferindo…' : 'Usar código'}
      </button>
    </form>
  );
}
