'use client';

import { AlertCircle, Eye, EyeOff, Lock } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import { entrarAdmin, type EstadoLogin } from '@/app/admin/actions';
import { btnPrimary, card, input, label } from '@/components/ui/styles';

export function LoginForm() {
  const [estado, acao, pendente] = useActionState<EstadoLogin, FormData>(entrarAdmin, {});
  const [ver, setVer] = useState(false);

  return (
    <form action={acao} className={`${card} p-5`}>
      <label htmlFor="senha" className={label}>
        Senha
      </label>
      <div className="relative">
        <Lock className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-neutral-500" aria-hidden />
        <input
          id="senha"
          name="senha"
          type={ver ? 'text' : 'password'}
          inputMode="numeric"
          autoComplete="current-password"
          autoFocus
          required
          className={`${input} pr-14 pl-12 text-lg tracking-widest`}
          placeholder="••••"
          aria-invalid={!!estado.erro}
        />
        <button
          type="button"
          onClick={() => setVer((v) => !v)}
          aria-label={ver ? 'Ocultar senha' : 'Mostrar senha'}
          className="absolute top-1/2 right-1 flex size-12 -translate-y-1/2 items-center justify-center rounded-lg text-neutral-400 hover:text-white"
        >
          {ver ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
        </button>
      </div>
      {estado.erro && (
        <p role="alert" className="mt-3 flex items-center gap-2 text-sm text-red-400">
          <AlertCircle className="size-4 shrink-0" aria-hidden /> {estado.erro}
        </p>
      )}
      <button type="submit" disabled={pendente} className={`${btnPrimary} mt-5`}>
        {pendente ? 'Entrando…' : 'Entrar'}
      </button>
      <Link href="/" className="mt-3 flex min-h-11 items-center justify-center text-sm text-neutral-400 hover:text-white">
        Voltar ao site
      </Link>
    </form>
  );
}
