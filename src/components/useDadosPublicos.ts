'use client';

import { useEffect, useState } from 'react';
import { carregarDadosPublicos, type DadosPublicos } from '@/app/actions/publico';

/** Uma única ida ao servidor por carregamento de página, compartilhada entre componentes. */
let emAndamento: Promise<DadosPublicos | null> | null = null;

function buscar(): Promise<DadosPublicos | null> {
  emAndamento ??= carregarDadosPublicos()
    .then((r) => (r.ok ? r.dados : null))
    .catch(() => null)
    .then((d) => {
      if (!d) emAndamento = null; // permite tentar de novo
      return d;
    });
  return emAndamento;
}

export type EstadoDadosPublicos =
  | { estado: 'carregando' }
  | { estado: 'erro'; tentarDeNovo: () => void }
  | { estado: 'ok'; dados: DadosPublicos };

/** Planos, serviços, turnos e WhatsApp oficial vindos do banco. */
export function useDadosPublicos(): EstadoDadosPublicos {
  const [tentativa, setTentativa] = useState(0);
  const [resultado, setResultado] = useState<{ tentativa: number; dados: DadosPublicos | null } | null>(null);

  useEffect(() => {
    let vivo = true;
    buscar().then((dados) => vivo && setResultado({ tentativa, dados }));
    return () => {
      vivo = false;
    };
  }, [tentativa]);

  if (!resultado || resultado.tentativa !== tentativa) return { estado: 'carregando' };
  if (!resultado.dados) return { estado: 'erro', tentarDeNovo: () => setTentativa((t) => t + 1) };
  return { estado: 'ok', dados: resultado.dados };
}
