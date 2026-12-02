'use client';

import { BadgeCheck, CalendarClock, Crown, RefreshCw, Save, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  aprovarAssinaturaAction,
  cancelarAssinaturaAction,
  dadosPlanosAction,
  recusarAssinaturaAction,
  renovarAssinaturaAction,
  salvarConfiguracoesAction,
  type DadosPlanosAdmin,
} from '@/app/actions/admin';
import { btnPrimary, card, input, label } from '@/components/ui/styles';
import { BARBEARIA } from '@/lib/config';
import { dataNaBarbearia, formatarData, hojeNaBarbearia } from '@/lib/datetime';
import { formatarBRL } from '@/lib/money';
import { formatarWhatsapp, normalizarWhatsapp } from '@/lib/phone';
import { getPlano } from '@/lib/plans';
import type { Assinatura, Plano, PlanoId, StatusAssinatura } from '@/types/models';
import {
  BotaoWhatsapp,
  btnAcao,
  EstadoCarregamento,
  Etiqueta,
  TituloSecao,
  useDadosAdmin,
  usePainel,
  Vazio,
} from './ui';

type Filtro = 'PENDENTE' | 'ATIVA' | 'EXPIRADA';

const FILTROS: { id: Filtro; nome: string; inclui: StatusAssinatura[] }[] = [
  { id: 'PENDENTE', nome: 'Pendentes', inclui: ['PENDENTE'] },
  { id: 'ATIVA', nome: 'Ativos', inclui: ['ATIVA'] },
  { id: 'EXPIRADA', nome: 'Expirados', inclui: ['EXPIRADA', 'CANCELADA', 'RECUSADA'] },
];

export function AbaPlanos() {
  const estado = useDadosAdmin('planos', dadosPlanosAction);
  if (estado.estado !== 'ok') {
    return (
      <div className="space-y-5">
        <h1 className="text-2xl font-bold">Assinantes</h1>
        <EstadoCarregamento estado={estado} />
      </div>
    );
  }
  return <ConteudoPlanos dados={estado.dados} />;
}

function ConteudoPlanos({ dados }: { dados: DadosPlanosAdmin }) {
  const { assinaturas, planos } = dados;
  const temPendente = assinaturas.some((a) => a.status === 'PENDENTE');
  const [filtro, setFiltro] = useState<Filtro>(temPendente ? 'PENDENTE' : 'ATIVA');
  const visiveis = assinaturas.filter((a) => FILTROS.find((f) => f.id === filtro)!.inclui.includes(a.status));

  return (
    <div className="space-y-8">
      <section>
        <h1 className="mb-3 text-2xl font-bold">Assinantes</h1>
        <div role="tablist" aria-label="Filtrar assinaturas" className="mb-4 grid grid-cols-3 gap-2">
          {FILTROS.map((f) => {
            const n = assinaturas.filter((a) => f.inclui.includes(a.status)).length;
            const ativo = filtro === f.id;
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={ativo}
                onClick={() => setFiltro(f.id)}
                className={`h-12 rounded-xl border text-sm font-semibold transition ${
                  ativo ? 'border-cout-gold bg-cout-gold text-black' : 'border-white/10 bg-cout-graphite text-neutral-300'
                }`}
              >
                {f.nome} <span className={ativo ? 'text-black/60' : 'text-neutral-500'}>{n}</span>
              </button>
            );
          })}
        </div>
        {visiveis.length === 0 ? (
          <Vazio>Nenhuma assinatura nesta lista.</Vazio>
        ) : (
          <ul className="space-y-3">
            {visiveis.map((a) => (
              <li key={a.id}>
                <CartaoAssinatura a={a} plano={planos.find((p) => p.id === a.planoId) ?? getPlano(a.planoId)} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <Configuracoes dados={dados} />
    </div>
  );
}

/* ------------------------------------------------------------------ */

function CartaoAssinatura({ a, plano }: { a: Assinatura; plano: Plano }) {
  const { executar, ocupado } = usePainel();
  const hoje = hojeNaBarbearia();
  const vence = a.fim ? dataNaBarbearia(a.fim) : undefined;
  const diasRestantes = vence ? Math.max(0, Math.round((Date.parse(vence) - Date.parse(hoje)) / 86_400_000)) : 0;
  const primeiro = a.nome.split(' ')[0];

  const rotuloStatus: Record<StatusAssinatura, string> = {
    PENDENTE: 'Aguardando Pix',
    ATIVA: 'Ativo',
    EXPIRADA: 'Expirado',
    CANCELADA: 'Cancelado',
    RECUSADA: 'Recusado',
  };

  return (
    <article className={`${card} p-4`} style={{ borderColor: `${plano.cor}40` }}>
      <div className="flex items-start gap-3">
        <div
          className="flex size-12 shrink-0 items-center justify-center rounded-xl text-black"
          style={{ backgroundColor: plano.cor }}
          aria-hidden
        >
          <Crown className="size-6" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-neutral-100">{a.nome}</p>
          <p className="text-xs text-neutral-400">{formatarWhatsapp(a.whatsapp)}</p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-semibold" style={{ color: plano.cor }}>
              {plano.nome}
            </span>
            <span className="text-sm text-neutral-400">· {formatarBRL(a.valorCentavos)}</span>
            <Etiqueta
              className={
                a.status === 'PENDENTE'
                  ? 'bg-amber-500/15 text-amber-300'
                  : a.status === 'ATIVA'
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : 'bg-white/10 text-neutral-400'
              }
            >
              {rotuloStatus[a.status]}
            </Etiqueta>
          </div>
        </div>
        <BotaoWhatsapp
          numero={a.whatsapp}
          compacto
          rotulo={`WhatsApp de ${a.nome}`}
          mensagem={
            a.status === 'ATIVA'
              ? `Olá ${primeiro}! Seu Plano ${plano.nome} está ativo: ${a.creditosRestantes} crédito(s), vence em ${vence ? formatarData(vence) : ''}.`
              : a.status === 'EXPIRADA'
                ? `Olá ${primeiro}! Seu Plano ${plano.nome} venceu. Quer renovar por mais 30 dias?`
                : `Olá ${primeiro}! Sobre o seu Plano ${plano.nome} na barbearia…`
          }
        />
      </div>

      {a.status === 'ATIVA' && (
        <div className="mt-4">
          <div className="flex items-baseline justify-between text-sm">
            <span className="text-neutral-300">
              <strong className="text-lg text-neutral-100">{a.creditosRestantes}</strong> de {plano.creditosPorCiclo} créditos
            </span>
            <span className={`flex items-center gap-1 text-xs ${diasRestantes <= 5 ? 'text-amber-300' : 'text-neutral-400'}`}>
              <CalendarClock className="size-4" aria-hidden />
              vence {vence ? formatarData(vence, { day: '2-digit', month: '2-digit' }) : '—'} ({diasRestantes}d)
            </span>
          </div>
          <div className="mt-2 flex gap-1" aria-hidden>
            {Array.from({ length: plano.creditosPorCiclo }, (_, i) => (
              <span
                key={i}
                className="h-2 flex-1 rounded-full"
                style={{ backgroundColor: i < a.creditosRestantes ? plano.cor : 'rgba(255,255,255,0.1)' }}
              />
            ))}
          </div>
        </div>
      )}

      <div className="mt-4 flex gap-2">
        {a.status === 'PENDENTE' && (
          <>
            <button
              type="button"
              disabled={ocupado}
              onClick={() =>
                executar(() => aprovarAssinaturaAction(a.id), `${primeiro} ativo: ${plano.creditosPorCiclo} créditos por 30 dias`)
              }
              className={`${btnAcao} flex-1 bg-gradient-to-r from-cout-gold to-cout-amber text-black`}
            >
              <BadgeCheck className="size-5" aria-hidden /> Aprovar Pagamento
            </button>
            <button
              type="button"
              disabled={ocupado}
              onClick={() => {
                if (confirm(`Recusar a assinatura de ${a.nome}?`)) executar(() => recusarAssinaturaAction(a.id), 'Assinatura recusada');
              }}
              className={`${btnAcao} border border-red-500/30 text-red-300 hover:bg-red-500/10`}
            >
              <X className="size-5" aria-hidden /> Recusar
            </button>
          </>
        )}
        {(a.status === 'ATIVA' || a.status === 'EXPIRADA' || a.status === 'CANCELADA') && (
          <button
            type="button"
            disabled={ocupado}
            onClick={() => {
              const aviso =
                a.status === 'ATIVA'
                  ? `Renovar o plano de ${a.nome}? Começa um novo ciclo de 30 dias a partir de hoje com ${plano.creditosPorCiclo} créditos (créditos atuais não acumulam).`
                  : `Renovar o plano de ${a.nome} por mais 30 dias com ${plano.creditosPorCiclo} créditos? Confirme que o Pix foi recebido.`;
              if (confirm(aviso)) executar(() => renovarAssinaturaAction(a.id), `Plano de ${primeiro} renovado por 30 dias`);
            }}
            className={`${btnAcao} flex-1 border border-cout-gold/60 text-cout-gold hover:bg-cout-gold/10`}
          >
            <RefreshCw className="size-5" aria-hidden /> Renovar +30 dias
          </button>
        )}
        {a.status === 'ATIVA' && (
          <button
            type="button"
            disabled={ocupado}
            onClick={() => {
              if (confirm(`Cancelar o plano de ${a.nome}? Os créditos restantes serão zerados.`)) {
                executar(() => cancelarAssinaturaAction(a.id), 'Plano cancelado');
              }
            }}
            aria-label={`Cancelar plano de ${a.nome}`}
            className={`${btnAcao} w-12 border border-white/10 px-0 text-neutral-400 hover:bg-white/5`}
          >
            <X className="size-5" aria-hidden />
          </button>
        )}
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Configurações                                                       */
/* ------------------------------------------------------------------ */

/** "90,00" | "90.00" | "90" | "R$ 1.234,50" → centavos (ou null se inválido). */
function paraCentavos(texto: string): number | null {
  let t = texto.replace(/[^\d,.]/g, '');
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

const paraTexto = (centavos: number) => (centavos / 100).toFixed(2).replace('.', ',');

function Configuracoes({ dados }: { dados: DadosPlanosAdmin }) {
  const { executar, ocupado } = usePainel();
  const { planos, servicos } = dados;

  // Valores iniciais vindos do banco; depois o formulário é dono do estado.
  const [pix, setPix] = useState(dados.pixChave);
  const [whats, setWhats] = useState(() => formatarWhatsapp(dados.whatsappOficial));
  const [precosPlanos, setPrecosPlanos] = useState<Record<string, string>>(() =>
    Object.fromEntries(planos.map((p) => [p.id, paraTexto(p.precoCentavos)])),
  );
  const [precosServicos, setPrecosServicos] = useState<Record<string, string>>(() =>
    Object.fromEntries(servicos.map((s) => [s.id, paraTexto(s.precoCentavos)])),
  );
  const [erro, setErro] = useState<string | null>(null);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro(null);

    // Chave Pix: CPF/CNPJ/telefone digitados com pontuação viram só dígitos.
    let chave = pix.trim();
    if (/^[\d.\-/()\s+]+$/.test(chave)) chave = chave.replace(/\D/g, '');
    if (!chave || chave.length > 77) return setErro('Informe uma chave Pix válida.');

    const numero = normalizarWhatsapp(whats);
    if (!/^55\d{10,11}$/.test(numero)) return setErro('WhatsApp oficial inválido (DDD + número).');

    const novosPlanos: Partial<Record<PlanoId, number>> = {};
    for (const p of planos) {
      const c = paraCentavos(precosPlanos[p.id] ?? '');
      if (!c) return setErro(`Preço inválido no Plano ${p.nome}.`);
      novosPlanos[p.id] = c;
    }
    const novosServicos: Record<string, number> = {};
    for (const s of servicos) {
      const c = paraCentavos(precosServicos[s.id] ?? '');
      if (c === null) return setErro(`Preço inválido em ${s.nome}.`);
      novosServicos[s.id] = c;
    }

    const ok = await executar(
      () =>
        salvarConfiguracoesAction({
          pixChave: chave,
          whatsappOficial: numero,
          precosPlanos: novosPlanos,
          precosServicos: novosServicos,
        }),
      'Configurações salvas',
    );
    if (ok) setPix(chave);
  }

  const campoPreco = (id: string, valor: string, onChange: (v: string) => void, cor?: string, nome?: string) => (
    <div key={id} className="flex items-center gap-3">
      <label htmlFor={`preco-${id}`} className="flex-1 text-sm font-medium text-neutral-200" style={cor ? { color: cor } : undefined}>
        {nome}
      </label>
      <div className="relative w-36">
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-neutral-500">R$</span>
        <input
          id={`preco-${id}`}
          className={`${input} h-12 pl-10 text-right`}
          inputMode="decimal"
          value={valor}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    </div>
  );

  return (
    <section>
      <h2 className="mb-3 text-2xl font-bold">Configurações</h2>
      <form onSubmit={salvar} noValidate className="space-y-4">
        <div className={`${card} space-y-4 p-4`}>
          <div>
            <label htmlFor="cfg-pix" className={label}>
              Chave Pix
            </label>
            <input id="cfg-pix" className={input} value={pix} onChange={(e) => setPix(e.target.value)} autoComplete="off" />
            <p className="mt-1.5 text-xs text-neutral-500">
              Padrão: CPF {BARBEARIA.pixChavePadrao}. Recebedor: {BARBEARIA.pixNomeRecebedor} · {BARBEARIA.pixCidade}.
            </p>
          </div>
          <div>
            <label htmlFor="cfg-whats" className={label}>
              WhatsApp oficial (recebe comprovantes)
            </label>
            <input
              id="cfg-whats"
              className={input}
              value={whats}
              onChange={(e) => setWhats(e.target.value)}
              inputMode="tel"
              placeholder="(33) 99910-1252"
            />
            <p className="mt-1.5 text-xs text-neutral-500">
              Se o link do WhatsApp não abrir a conversa certa, teste com/sem o 9 depois do DDD.
            </p>
          </div>
        </div>

        <div className={`${card} space-y-3 p-4`}>
          <TituloSecao>Preços dos planos (30 dias)</TituloSecao>
          {planos.map((p) =>
            campoPreco(p.id, precosPlanos[p.id] ?? '', (v) => setPrecosPlanos((s) => ({ ...s, [p.id]: v })), p.cor, p.nome),
          )}
        </div>

        <div className={`${card} space-y-3 p-4`}>
          <TituloSecao>Serviços avulsos</TituloSecao>
          {servicos.map((s) =>
            campoPreco(s.id, precosServicos[s.id] ?? '', (v) => setPrecosServicos((st) => ({ ...st, [s.id]: v })), undefined, s.nome),
          )}
        </div>

        {erro && (
          <p role="alert" className="text-sm text-red-400">
            {erro}
          </p>
        )}
        <button type="submit" disabled={ocupado} aria-busy={ocupado} className={btnPrimary}>
          <Save className="size-5" aria-hidden /> {ocupado ? 'Salvando…' : 'Salvar configurações'}
        </button>
      </form>
    </section>
  );
}
