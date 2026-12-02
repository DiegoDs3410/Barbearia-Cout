/** Classes reutilizáveis (tema preto fosco + dourado). Alvos de toque ≥ 44px. */

const base =
  'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100';

export const btnPrimary = `${base} h-14 w-full bg-gradient-to-r from-cout-gold to-cout-amber px-5 text-base text-black shadow-lg shadow-cout-gold/10 hover:brightness-110`;

export const btnSecondary = `${base} h-14 w-full border border-cout-gold/70 bg-transparent px-5 text-base text-cout-gold hover:bg-cout-gold/10`;

export const btnGhost = `${base} h-11 px-3 text-sm text-neutral-300 hover:bg-white/5 hover:text-white`;

export const card = 'rounded-2xl border border-white/10 bg-cout-graphite';

export const input =
  'h-14 w-full rounded-xl border border-white/10 bg-cout-black px-4 text-base text-neutral-100 placeholder:text-neutral-500 focus:border-cout-gold focus:outline-none';

export const label = 'mb-2 block text-sm font-medium text-neutral-300';

export const sectionTitle = 'text-2xl font-bold tracking-tight text-neutral-100';

export const eyebrow = 'text-xs font-semibold uppercase tracking-[0.2em] text-cout-gold';
