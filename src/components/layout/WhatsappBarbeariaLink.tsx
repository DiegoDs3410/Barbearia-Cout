'use client';

import type { ReactNode } from 'react';
import { useDadosPublicos } from '@/components/useDadosPublicos';
import { linkWhatsappBarbearia } from '@/lib/whatsapp';

/** Link wa.me para o WhatsApp oficial (o número salvo no /admin; fallback em lib/config.ts). */
export function WhatsappBarbeariaLink({
  mensagem,
  className,
  children,
}: {
  mensagem?: string;
  className?: string;
  children: ReactNode;
}) {
  const publicos = useDadosPublicos();
  const numero = publicos.estado === 'ok' ? publicos.dados.whatsappOficial : undefined;
  return (
    <a href={linkWhatsappBarbearia(mensagem, numero)} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
    </a>
  );
}
