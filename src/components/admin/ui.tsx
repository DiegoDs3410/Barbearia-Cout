'use client';

import { CalendarDays, CheckCircle2, MessageCircle, XCircle } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { formatarData, hojeNaBarbearia, somarDias } from '@/lib/datetime';
import { linkWhatsapp } from '@/lib/whatsapp';
import { servicosIndividuais } from '@/lib/plans';
import type { Resultado, ServicoAvulso, ServicoBase } from '@/types/models';

/* ------------------------------------------------------------------ */
/* Contexto do painel: força releitura do banco + toast                */
/* ------------------------------------------------------------------ */

type Toast = { id: number; tipo: 'ok' | 'erro'; texto: string };

interface PainelCtx {
  /** Muda a cada mutação → as abas releem o banco. */
  versao: number;
  atualizar: () => void;
  avisar: (texto: string, tipo?: Toast['tipo']) => void;
  /** Executa uma Server Action de mutação, mostra o resultado e atualiza a tela. */
  executar: (fn: () => Promise<Resultado<unknown>>, sucesso: string) => Promise<boolean>;
  /** true enquanto uma mutação está em andamento (evita toque duplo). */
  ocupado: boolean;
}

const Ctx = createContext<PainelCtx | null>(null);

export function usePainel(): PainelCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('usePainel fora do PainelProvider');
  return c;
}

export function PainelProvider({ children }: { children: ReactNode }) {
  const [versao, setVersao] = useState(0);
  const [toast, setToast] = useState<Toast | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const seq = useRef(0);
  const emAndamento = useRef(false);

  const atualizar = useCallback(() => setVersao((v) => v + 1), []);
  const avisar = useCallback((texto: string, tipo: Toast['tipo'] = 'ok') => {
    seq.current += 1;
    setToast({ id: seq.current, tipo, texto });
  }, []);
  const executar = useCallback(
    async (fn: () => Promise<Resultado<unknown>>, sucesso: string) => {
      if (emAndamento.current) return false;
      emAndamento.current = true;
      setOcupado(true);
      try {
        const r = await fn();
        if (r.ok) avisar(sucesso);
        else avisar(r.erro, 'erro');
        return r.ok;
      } catch {
        avisar('Sem conexão com o servidor. Tente de novo.', 'erro');
        return false;
      } finally {
        emAndamento.current = false;
        setOcupado(false);
        atualizar();
      }
    },
    [avisar, atualizar],
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  return (
    <Ctx.Provider value={{ versao, atualizar, avisar, executar, ocupado }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[60] flex justify-center px-4"
      >
        {toast && (
          <p
            key={toast.id}
            role={toast.tipo === 'erro' ? 'alert' : 'status'}
            className={`flex max-w-md items-center gap-2 rounded-2xl px-4 py-3 text-sm font-medium shadow-2xl ${
              toast.tipo === 'ok' ? 'bg-emerald-500 text-black' : 'bg-red-500 text-white'
            }`}
          >
            {toast.tipo === 'ok' ? (
              <CheckCircle2 className="size-5 shrink-0" aria-hidden />
            ) : (
              <XCircle className="size-5 shrink-0" aria-hidden />
            )}
            {toast.texto}
          </p>
        )}
      </div>
    </Ctx.Provider>
  );
}

/* ------------------------------------------------------------------ */
/* Leitura de dados do painel                                           */
/* ------------------------------------------------------------------ */

export type EstadoDados<T> =
  | { estado: 'carregando' }
  | { estado: 'erro'; erro: string }
  | { estado: 'ok'; dados: T; /** true enquanto relê após uma mutação */ atualizando: boolean };

/**
 * Lê dados do banco via Server Action. Relê quando `chave` muda e após cada
 * mutação (`versao`). Mantém os dados anteriores da mesma chave durante a releitura.
 */
export function useDadosAdmin<T>(chave: string, carregar: () => Promise<Resultado<T>>): EstadoDados<T> {
  const { versao } = usePainel();
  const [res, setRes] = useState<{ chave: string; versao: number; r: Resultado<T> } | null>(null);
  useEffect(() => {
    let vivo = true;
    carregar()
      .catch((): Resultado<T> => ({ ok: false, erro: 'Sem conexão com o servidor.' }))
      .then((r) => vivo && setRes({ chave, versao, r }));
    return () => {
      vivo = false;
    };
    // `carregar` depende só do que já está codificado em `chave`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, versao]);

  if (!res || res.chave !== chave) return { estado: 'carregando' };
  if (!res.r.ok) return { estado: 'erro', erro: res.r.erro };
  return { estado: 'ok', dados: res.r.dados, atualizando: res.versao !== versao };
}

/** Placeholder de carregamento / erro para as abas. */
export function EstadoCarregamento({ estado }: { estado: EstadoDados<unknown> }) {
  const { atualizar } = usePainel();
  if (estado.estado === 'erro') {
    return (
      <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200" role="alert">
        <p>{estado.erro}</p>
        <button type="button" onClick={atualizar} className="mt-2 min-h-11 font-semibold text-cout-gold underline">
          Tentar de novo
        </button>
      </div>
    );
  }
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Carregando">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-20 animate-pulse rounded-2xl bg-cout-graphite" />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Seletor de data: Hoje / Amanhã / chips / calendário                  */
/* ------------------------------------------------------------------ */

const DIAS_NA_FAIXA = 21;

export function SeletorData({ data, onChange }: { data: string; onChange: (d: string) => void }) {
  const hoje = hojeNaBarbearia();
  const amanha = somarDias(hoje, 1);
  const faixa = useRef<HTMLDivElement>(null);

  // Mantém o chip selecionado visível.
  useEffect(() => {
    faixa.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [data]);

  const rapido = (alvo: string, rotulo: string) => (
    <button
      type="button"
      onClick={() => onChange(alvo)}
      className={`h-12 flex-1 rounded-xl border text-sm font-semibold transition ${
        data === alvo
          ? 'border-cout-gold bg-cout-gold text-black'
          : 'border-white/10 bg-cout-graphite text-neutral-200 hover:border-cout-gold/50'
      }`}
    >
      {rotulo}
    </button>
  );

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        {rapido(hoje, 'Hoje')}
        {rapido(amanha, 'Amanhã')}
        <label className="relative flex h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/10 bg-cout-graphite text-sm font-semibold text-neutral-200 hover:border-cout-gold/50">
          <CalendarDays className="size-4 text-cout-gold" aria-hidden />
          Data
          <input
            type="date"
            value={data}
            onChange={(e) => e.target.value && onChange(e.target.value)}
            aria-label="Escolher outra data no calendário"
            className="absolute inset-0 cursor-pointer opacity-0"
          />
        </label>
      </div>
      <div
        ref={faixa}
        role="radiogroup"
        aria-label="Dias"
        className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {Array.from({ length: DIAS_NA_FAIXA }, (_, i) => somarDias(hoje, i)).map((d) => {
          const ativo = d === data;
          return (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={ativo}
              aria-label={formatarData(d, { weekday: 'long', day: '2-digit', month: 'long' })}
              onClick={() => onChange(d)}
              className={`flex h-16 w-14 shrink-0 snap-start flex-col items-center justify-center rounded-xl border transition ${
                ativo ? 'border-cout-gold bg-cout-gold text-black' : 'border-white/10 bg-cout-graphite text-neutral-200'
              }`}
            >
              <span className={`text-[10px] font-medium uppercase ${ativo ? 'text-black/70' : 'text-neutral-400'}`}>
                {formatarData(d, { weekday: 'short' }).replace('.', '')}
              </span>
              <span className="text-lg leading-tight font-bold">{formatarData(d, { day: '2-digit' })}</span>
            </button>
          );
        })}
      </div>
      <p className="text-center text-sm font-medium text-neutral-300 first-letter:uppercase">
        {formatarData(data, { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Pequenos componentes                                                 */
/* ------------------------------------------------------------------ */

/** Botão verde do WhatsApp (abre wa.me do cliente). */
export function BotaoWhatsapp({
  numero,
  mensagem,
  rotulo,
  compacto = false,
}: {
  numero: string;
  mensagem?: string;
  rotulo?: string;
  compacto?: boolean;
}) {
  if (!numero) return null;
  return (
    <a
      href={linkWhatsapp(numero, mensagem)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={rotulo ?? 'Abrir WhatsApp do cliente'}
      className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-500/15 font-semibold text-emerald-400 transition hover:bg-emerald-500/25 active:scale-[0.98] ${
        compacto ? 'size-12' : 'h-12 px-4 text-sm'
      }`}
    >
      <MessageCircle className="size-5" aria-hidden />
      {!compacto && (rotulo ?? 'WhatsApp')}
    </a>
  );
}

export function TituloSecao({ children, extra }: { children: ReactNode; extra?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="text-lg font-bold text-neutral-100">{children}</h2>
      {extra}
    </div>
  );
}

export function Vazio({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-2xl border border-dashed border-white/10 px-4 py-6 text-center text-sm text-neutral-400">
      {children}
    </p>
  );
}

/**
 * Botões grandes para escolher serviços base (multi-seleção), vindos do
 * catálogo: individuais ativos + os já selecionados (mesmo se desativados).
 */
export function SeletorServicos({
  valor,
  onChange,
  catalogo,
}: {
  valor: ServicoBase[];
  onChange: (s: ServicoBase[]) => void;
  catalogo: readonly ServicoAvulso[];
}) {
  const opcoes = servicosIndividuais(catalogo).filter((s) => s.ativo || valor.includes(s.componentes[0]));
  const ordem = opcoes.map((s) => s.componentes[0]);
  return (
    <div className="grid grid-cols-2 gap-2 min-[400px]:grid-cols-3">
      {opcoes.map((item) => {
        const s = item.componentes[0];
        const ativo = valor.includes(s);
        return (
          <button
            key={s}
            type="button"
            aria-pressed={ativo}
            onClick={() => onChange(ativo ? valor.filter((x) => x !== s) : ordem.filter((x) => x === s || valor.includes(x)))}
            className={`min-h-12 rounded-xl border px-2 py-1 text-sm leading-tight font-semibold break-words transition ${
              ativo ? 'border-cout-gold bg-cout-gold/15 text-cout-gold' : 'border-white/10 bg-cout-black text-neutral-300'
            }`}
          >
            {item.nome}
          </button>
        );
      })}
    </div>
  );
}

/** "90,00" | "90.00" | "90" | "R$ 1.234,50" → centavos (ou null se inválido). */
export function paraCentavos(texto: string): number | null {
  let t = texto.replace(/[^\d,.]/g, '');
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

/** 9000 → "90,00" (para preencher campos de preço). */
export const centavosParaTexto = (centavos: number) => (centavos / 100).toFixed(2).replace('.', ',');

/** Campo de preço em R$ (teclado numérico, fonte 16px). */
export function CampoPreco({
  id,
  rotulo,
  valor,
  onChange,
}: {
  id: string;
  rotulo: string;
  valor: string;
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-medium text-neutral-300">
        {rotulo}
      </label>
      <div className="relative">
        <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-base text-neutral-500">R$</span>
        <input
          id={id}
          className="h-14 w-full rounded-xl border border-white/10 bg-cout-black pr-4 pl-12 text-base text-neutral-100 focus:border-cout-gold focus:outline-none"
          inputMode="decimal"
          value={valor}
          onChange={(e) => onChange(e.target.value)}
          placeholder="0,00"
        />
      </div>
    </div>
  );
}

/** Interruptor grande (ativo/inativo) — alvo de toque ≥ 44px. */
export function Interruptor({
  ligado,
  onChange,
  rotulo,
  descricao,
}: {
  ligado: boolean;
  onChange: (v: boolean) => void;
  rotulo: string;
  descricao?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      onClick={() => onChange(!ligado)}
      className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border border-white/10 bg-cout-black px-4 py-2 text-left"
    >
      <span className="min-w-0">
        <span className="block font-semibold text-neutral-100">{rotulo}</span>
        {descricao && <span className="block text-xs text-neutral-400">{descricao}</span>}
      </span>
      <span
        aria-hidden
        className={`relative h-7 w-12 shrink-0 rounded-full transition ${ligado ? 'bg-cout-gold' : 'bg-white/15'}`}
      >
        <span
          className={`absolute top-0.5 size-6 rounded-full bg-white shadow transition-all ${ligado ? 'left-[calc(100%-1.625rem)]' : 'left-0.5'}`}
        />
      </span>
    </button>
  );
}

/** Rótulos de cor para os status da linha do tempo / assinaturas. */
export function Etiqueta({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${className}`}>
      {children}
    </span>
  );
}

export const btnAcao =
  'inline-flex h-12 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold transition active:scale-[0.98] disabled:opacity-40';
