'use client';

import { useEffect, useState } from 'react';
import { sessaoClienteAction, type ClienteLogado } from '@/app/entrar/actions';
import { mascararTelefone } from '@/lib/phone';

/**
 * Lê quem está logado e preenche nome e WhatsApp (só se ainda estiverem vazios).
 * Devolve `undefined` enquanto carrega e `null` se não houver login.
 */
export function usePreencherCliente(
  setNome: (f: (v: string) => string) => void,
  setTelefone: (f: (v: string) => string) => void,
  /** Chamado uma vez quando há login. */
  aoEntrar?: () => void,
): ClienteLogado | null | undefined {
  const [cliente, setCliente] = useState<ClienteLogado | null | undefined>(undefined);
  useEffect(() => {
    let ativo = true;
    sessaoClienteAction()
      .then((s) => {
        if (!ativo) return;
        setCliente(s);
        if (!s) return;
        setNome((v) => v || s.nome);
        setTelefone((v) => v || mascararTelefone(s.whatsapp));
        aoEntrar?.();
      })
      .catch(() => ativo && setCliente(null));
    return () => {
      ativo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return cliente;
}
