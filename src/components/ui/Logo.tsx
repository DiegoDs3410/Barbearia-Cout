import Image from 'next/image';
import { BARBEARIA } from '@/lib/config';

/** Logo oficial (arquivo 477×516). */
export function Logo({ size = 64, priority = false, className = '' }: { size?: number; priority?: boolean; className?: string }) {
  return (
    <Image
      src={BARBEARIA.logo}
      alt={`Logo ${BARBEARIA.nome}`}
      width={size}
      height={Math.round((size * 516) / 477)}
      priority={priority}
      // O JPG tem fundo preto puro; "lighten" funde com o preto fosco do tema.
      className={`mix-blend-lighten ${className}`}
    />
  );
}
