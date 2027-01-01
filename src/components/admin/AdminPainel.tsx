'use client';

import { CalendarClock, Crown, Gem, LogOut, Repeat, Settings, ShieldBan } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { contarPendentesAction } from '@/app/actions/admin';
import { sairAdmin } from '@/app/admin/actions';
import { Logo } from '@/components/ui/Logo';
import { useMounted } from '@/components/ui/useMounted';
import { AbaAgenda } from './AbaAgenda';
import { AbaAjustes } from './AbaAjustes';
import { AbaFixos } from './AbaFixos';
import { AbaHorarios } from './AbaHorarios';
import { AbaPlanos } from './AbaPlanos';
import { AbaVips } from './AbaVips';
import { PainelProvider, useDadosAdmin } from './ui';

const ABAS = [
  { id: 'agenda', nome: 'Agenda', Icone: CalendarClock },
  { id: 'horarios', nome: 'Horários', Icone: ShieldBan },
  { id: 'fixos', nome: 'Fixos', Icone: Repeat },
  { id: 'planos', nome: 'Planos', Icone: Crown },
  { id: 'vips', nome: 'VIPs', Icone: Gem },
  { id: 'ajustes', nome: 'Ajustes', Icone: Settings },
] as const;
type AbaId = (typeof ABAS)[number]['id'];

const CHAVE_ABA = 'cout:admin-aba';

export function AdminPainel({ nome }: { nome: string }) {
  // A aba salva fica no localStorage: só renderiza o painel após hidratar.
  const mounted = useMounted();
  return <PainelProvider>{mounted ? <Conteudo nome={nome} /> : <Carregando />}</PainelProvider>;
}

function abaSalva(): AbaId {
  try {
    const salva = localStorage.getItem(CHAVE_ABA);
    return ABAS.find((a) => a.id === salva)?.id ?? 'agenda';
  } catch {
    return 'agenda';
  }
}

function Carregando() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-3 px-4 pt-20" aria-busy="true" aria-label="Carregando">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-20 animate-pulse rounded-2xl bg-cout-graphite" />
      ))}
    </div>
  );
}

function Conteudo({ nome }: { nome: string }) {
  // Lembra a última aba aberta (conveniência local).
  const [aba, setAba] = useState<AbaId>(abaSalva);

  function trocar(id: AbaId) {
    setAba(id);
    window.scrollTo({ top: 0 });
    try {
      localStorage.setItem(CHAVE_ABA, id);
    } catch {
      /* sem storage */
    }
  }

  // Badges de pendências: Pix de agendamentos (Agenda) e de planos (Planos).
  // Relê a cada mutação e ao trocar de aba.
  const pendentesQ = useDadosAdmin(`pendentes|${aba}`, contarPendentesAction);
  const badges: Partial<Record<AbaId, number>> =
    pendentesQ.estado === 'ok' ? { agenda: pendentesQ.dados.pagamentos, planos: pendentesQ.dados.assinaturas } : {};

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 border-b border-white/5 bg-cout-black/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-3xl items-center gap-3 px-4">
          <Link href="/" className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2" aria-label="Ver o site">
            <Logo size={34} />
          </Link>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate font-bold text-cout-gold">{nome}</p>
            <p className="text-xs text-neutral-400">Painel do barbeiro</p>
          </div>
          <form action={sairAdmin}>
            <button
              type="submit"
              className="flex h-11 items-center gap-2 rounded-xl px-3 text-sm text-neutral-300 hover:bg-white/5 hover:text-white"
            >
              <LogOut className="size-5" aria-hidden /> Sair
            </button>
          </form>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-4 pb-[calc(6rem+env(safe-area-inset-bottom))]">
        {aba === 'agenda' ? (
          <AbaAgenda />
        ) : aba === 'horarios' ? (
          <AbaHorarios />
        ) : aba === 'fixos' ? (
          <AbaFixos />
        ) : aba === 'planos' ? (
          <AbaPlanos />
        ) : aba === 'vips' ? (
          <AbaVips />
        ) : (
          <AbaAjustes />
        )}
      </main>

      <nav
        aria-label="Abas do painel"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-cout-graphite/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
      >
        <div className="mx-auto grid max-w-3xl grid-cols-6">
          {ABAS.map(({ id, nome: rotulo, Icone }) => {
            const ativo = aba === id;
            const pendentes = badges[id] ?? 0;
            return (
              <button
                key={id}
                type="button"
                onClick={() => trocar(id)}
                aria-current={ativo ? 'page' : undefined}
                className={`relative flex h-16 min-w-0 flex-col items-center justify-center gap-1 px-0.5 text-[11px] font-medium transition min-[380px]:text-xs ${
                  ativo ? 'text-cout-gold' : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                {ativo && <span className="absolute inset-x-4 top-0 h-0.5 rounded-full bg-cout-gold" aria-hidden />}
                <Icone className="size-6 shrink-0" aria-hidden />
                <span className="max-w-full truncate">{rotulo}</span>
                {pendentes > 0 && (
                  <span
                    className="absolute top-1.5 left-1/2 ml-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-cout-amber px-1 text-[11px] font-bold text-black"
                    aria-label={`${pendentes} aguardando pagamento`}
                  >
                    {pendentes}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
