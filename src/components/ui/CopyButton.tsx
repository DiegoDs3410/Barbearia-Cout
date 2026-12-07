'use client';

import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { btnPrimary } from './styles';

async function copiar(texto: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      // Alguns navegadores embutidos (apps de banco/redes sociais) deixam a
      // promessa pendurada: após 800 ms cai no fallback.
      const ok = await Promise.race([
        navigator.clipboard.writeText(texto).then(() => true),
        new Promise<false>((r) => setTimeout(() => r(false), 800)),
      ]);
      if (ok) return true;
    }
  } catch {
    // cai no fallback
  }
  try {
    const area = document.createElement('textarea');
    area.value = texto;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, texto.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

/** Botão de largura total, 1 toque, com feedback "Copiado!". */
export function CopyButton({ texto, rotulo }: { texto: string; rotulo: string }) {
  const [estado, setEstado] = useState<'idle' | 'ok' | 'erro'>('idle');

  useEffect(() => {
    if (estado === 'idle') return;
    const t = setTimeout(() => setEstado('idle'), 2500);
    return () => clearTimeout(t);
  }, [estado]);

  return (
    <button
      type="button"
      onClick={async () => setEstado((await copiar(texto)) ? 'ok' : 'erro')}
      className={`${btnPrimary} px-3 text-center leading-tight ${estado === 'ok' ? 'from-emerald-400 to-emerald-500' : ''}`}
      aria-live="polite"
    >
      {estado === 'ok' ? (
        <>
          <Check className="size-5" aria-hidden /> Copiado!
        </>
      ) : estado === 'erro' ? (
        'Não foi possível copiar — selecione o código abaixo'
      ) : (
        <>
          <Copy className="size-5" aria-hidden /> {rotulo}
        </>
      )}
    </button>
  );
}
