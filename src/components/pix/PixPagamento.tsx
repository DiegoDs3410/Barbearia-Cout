'use client';

import { MessageCircle, ShieldCheck } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { CopyButton } from '@/components/ui/CopyButton';
import { btnSecondary } from '@/components/ui/styles';
import { formatarBRL } from '@/lib/money';

/**
 * QR Code Pix + "Copiar Código Pix" (1 toque, largura total) + "Enviar
 * Comprovante no WhatsApp". Usado no plano e no agendamento avulso.
 */
export function PixPagamento({
  pixPayload,
  linkComprovante,
  valorCentavos,
  recebedor,
}: {
  pixPayload: string;
  linkComprovante: string;
  valorCentavos: number;
  recebedor?: string;
}) {
  return (
    <div>
      <div className="mx-auto mb-5 w-fit max-w-full rounded-2xl bg-white p-3 min-[380px]:p-4">
        <QRCodeSVG
          value={pixPayload}
          size={208}
          level="M"
          className="h-auto w-[min(208px,60vw)]"
          title={`QR Code Pix de ${formatarBRL(valorCentavos)}`}
        />
      </div>

      <div className="space-y-3">
        <CopyButton texto={pixPayload} rotulo="Copiar Código Pix" />
        {/* WhatsApp abre o app/conversa: única navegação externa (nova aba). */}
        <a href={linkComprovante} target="_blank" rel="noopener noreferrer" className={`${btnSecondary} px-3 text-center leading-tight`}>
          <MessageCircle className="size-5 shrink-0" aria-hidden /> Enviar Comprovante no WhatsApp
        </a>
      </div>

      <details className="mt-5 text-sm text-neutral-400">
        <summary className="flex min-h-11 cursor-pointer items-center">Ver código Pix</summary>
        <p className="mt-1 rounded-xl bg-cout-black p-3 font-mono text-xs break-all text-neutral-300 select-all">{pixPayload}</p>
      </details>

      {recebedor && (
        <p className="mt-4 flex items-start gap-2 text-xs text-neutral-500">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-cout-gold" aria-hidden />
          Confira se o recebedor é {recebedor} antes de confirmar o pagamento.
        </p>
      )}
    </div>
  );
}
