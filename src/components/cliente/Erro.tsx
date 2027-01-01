import { AlertCircle } from 'lucide-react';
import type { EstadoEntrar } from '@/app/entrar/actions';

export function Erro({ estado }: { estado: EstadoEntrar }) {
  if (!estado.erro) return null;
  return (
    <p role="alert" className="flex items-center gap-2 text-sm text-red-400">
      <AlertCircle className="size-4 shrink-0" aria-hidden /> {estado.erro}
    </p>
  );
}
