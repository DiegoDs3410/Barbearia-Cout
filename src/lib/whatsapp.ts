import { BARBEARIA } from '@/lib/config';
import { normalizarWhatsapp } from '@/lib/phone';

/** https://wa.me/<numero>?text=<mensagem> */
export function linkWhatsapp(numero: string, mensagem?: string): string {
  const base = `https://wa.me/${normalizarWhatsapp(numero)}`;
  return mensagem ? `${base}?text=${encodeURIComponent(mensagem)}` : base;
}

/**
 * Link para o WhatsApp oficial da barbearia.
 * `numero`: o salvo no /admin (vem do servidor); fallback BARBEARIA.whatsapp.
 */
export function linkWhatsappBarbearia(mensagem?: string, numero?: string): string {
  // O número oficial já vem com DDI; não passar pelo normalizador para não alterá-lo.
  const base = `https://wa.me/${numero?.replace(/\D/g, '') || BARBEARIA.whatsapp}`;
  return mensagem ? `${base}?text=${encodeURIComponent(mensagem)}` : base;
}
