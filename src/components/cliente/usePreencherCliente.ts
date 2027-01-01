'use client';

import { useEffect } from 'react';
import { sessaoClienteAction } from '@/app/entrar/actions';
import { mascararTelefone } from '@/lib/phone';

/** Preenche nome e WhatsApp com os dados de quem entrou (só se ainda estiverem vazios). */
export function usePreencherCliente(setNome: (f: (v: string) => string) => void, setTelefone: (f: (v: string) => string) => void) {
  useEffect(() => {
    let ativo = true;
    sessaoClienteAction()
      .then((s) => {
        if (!ativo || !s) return;
        setNome((v) => v || s.nome);
        setTelefone((v) => v || mascararTelefone(s.whatsapp));
      })
      .catch(() => {});
    return () => {
      ativo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
