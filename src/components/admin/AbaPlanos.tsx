'use client';

import { BadgeCheck, CalendarClock, Crown, KeyRound, Minus, Pencil, Plus, RefreshCw, Save, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  ajustarCreditosAction,
  aprovarAssinaturaAction,
  cancelarAssinaturaAction,
  dadosPlanosAction,
  gerarCodigoAssinaturaAction,
  recusarAssinaturaAction,
  renovarAssinaturaAction,
  salvarPlanoAction,
  type DadosPlanosAdmin,
} from '@/app/actions/admin';
import { CopyButton } from '@/components/ui/CopyButton';
import { Sheet } from '@/components/ui/Sheet';
import { btnPrimary, btnSecondary, card, input, label } from '@/components/ui/styles';
import { dataNaBarbearia, formatarData, hojeNaBarbearia } from '@/lib/datetime';
import { formatarBRL } from '@/lib/money';
import { formatarWhatsapp } from '@/lib/phone';
import { descreverServicos } from '@/lib/plans';
import type { Assinatura, Plano, ServicoAvulso, ServicoBase, StatusAssinatura } from '@/types/models';
import {
  BotaoWhatsapp,
  btnAcao,
  CampoPreco,
  centavosParaTexto,
  EstadoCarregamento,
  Etiqueta,
  Interruptor,
  paraCentavos,
  SeletorServicos,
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
                <CartaoAssinatura a={a} plano={planos.find((p) => p.id === a.planoId) ?? planoDesconhecido(a)} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <GestaoPlanos planos={planos} servicos={dados.servicos} />
    </div>
  );
}

/** Plano removido do catálogo: mostra a assinatura mesmo assim. */
function planoDesconhecido(a: Assinatura): Plano {
  return { id: a.planoId, nome: a.planoId, precoCentavos: a.valorCentavos, servicos: [], creditosPorCiclo: a.creditosRestantes, cor: '#A3A3A3', ativo: false };
}

/* ------------------------------------------------------------------ */

function CartaoAssinatura({ a, plano }: { a: Assinatura; plano: Plano }) {
  const { executar, ocupado } = usePainel();
  const hoje = hojeNaBarbearia();
  const vence = a.fim ? dataNaBarbearia(a.fim) : undefined;
  const diasRestantes = vence ? Math.max(0, Math.round((Date.parse(vence) - Date.parse(hoje)) / 86_400_000)) : 0;
  const primeiro = a.nome.split(' ')[0];

  const rotuloStatus: Record<StatusAssinatura, string> = {
    PENDENTE: 'Aguardando pagamento',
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
              ? `Olá ${primeiro}! Seu Plano ${plano.nome} está ativo: ${a.creditosRestantes} crédito(s), vence em ${vence ? formatarData(vence) : ''}.` +
                (a.codigo
                  ? `\nSeu código do plano é: ${a.codigo}\nNo site, em Planos, toque em "Tenho o código do plano" e digite esse código.`
                  : '')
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
            {Array.from({ length: Math.max(plano.creditosPorCiclo, a.creditosRestantes) }, (_, i) => (
              <span
                key={i}
                className="h-2 flex-1 rounded-full"
                style={{ backgroundColor: i < a.creditosRestantes ? plano.cor : 'rgba(255,255,255,0.1)' }}
              />
            ))}
          </div>
          <AjusteCreditos a={a} />
          <div className="mt-3 rounded-xl border border-white/10 bg-cout-black p-3">
            {a.codigo ? (
              <>
                <p className="text-xs text-neutral-400">Código do plano (envie pelo botão do WhatsApp acima)</p>
                <p className="mt-1 flex items-center gap-2 font-mono text-lg tracking-widest text-cout-gold">
                  <KeyRound className="size-4 shrink-0" aria-hidden /> {a.codigo}
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <CopyButton texto={a.codigo} rotulo="Copiar" />
                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => {
                      if (confirm(`Gerar um código novo para ${a.nome}? O código atual para de funcionar.`)) {
                        executar(() => gerarCodigoAssinaturaAction(a.id), 'Código novo gerado');
                      }
                    }}
                    className={`${btnAcao} border border-white/10 text-neutral-200 hover:bg-white/5`}
                  >
                    <RefreshCw className="size-4" aria-hidden /> Novo código
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-xs text-neutral-400">
                  Este plano é de antes dos códigos e funciona pelo WhatsApp. Gere um código para ele entrar com segurança.
                </p>
                <button
                  type="button"
                  disabled={ocupado}
                  onClick={() => executar(() => gerarCodigoAssinaturaAction(a.id), 'Código gerado')}
                  className={`${btnAcao} mt-2 w-full border border-cout-gold/60 text-cout-gold hover:bg-cout-gold/10`}
                >
                  <KeyRound className="size-4" aria-hidden /> Gerar código
                </button>
              </>
            )}
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {a.status === 'PENDENTE' && (
          <>
            <button
              type="button"
              disabled={ocupado}
              onClick={() =>
                executar(
                  () => aprovarAssinaturaAction(a.id),
                  `${primeiro} ativo. Envie o código do plano pelo WhatsApp.`,
                )
              }
              className={`${btnAcao} h-14 min-w-0 flex-1 bg-gradient-to-r from-cout-gold to-cout-amber text-base text-black`}
            >
              <BadgeCheck className="size-5 shrink-0" aria-hidden /> Confirmar Pagamento
            </button>
            <button
              type="button"
              disabled={ocupado}
              onClick={() => {
                if (confirm(`Recusar a assinatura de ${a.nome}?`)) executar(() => recusarAssinaturaAction(a.id), 'Assinatura recusada');
              }}
              className={`${btnAcao} h-14 border border-red-500/30 text-red-300 hover:bg-red-500/10`}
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
            className={`${btnAcao} min-w-0 flex-1 border border-cout-gold/60 text-cout-gold hover:bg-cout-gold/10`}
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
/* Ajuste manual de créditos                                           */
/* ------------------------------------------------------------------ */

function AjusteCreditos({ a }: { a: Assinatura }) {
  const { executar, ocupado } = usePainel();
  const [saldo, setSaldo] = useState(a.creditosRestantes);
  const mudou = saldo !== a.creditosRestantes;
  const passo = (d: number) => setSaldo((s) => Math.min(99, Math.max(0, s + d)));

  return (
    <div className="mt-3 flex items-center gap-2">
      <span className="text-sm text-neutral-400">Ajustar:</span>
      <button
        type="button"
        onClick={() => passo(-1)}
        disabled={saldo <= 0}
        aria-label="Diminuir créditos"
        className="flex size-11 items-center justify-center rounded-xl border border-white/10 text-neutral-200 disabled:opacity-35"
      >
        <Minus className="size-5" aria-hidden />
      </button>
      <span className="w-8 text-center text-lg font-bold tabular-nums" aria-live="polite">
        {saldo}
      </span>
      <button
        type="button"
        onClick={() => passo(1)}
        disabled={saldo >= 99}
        aria-label="Aumentar créditos"
        className="flex size-11 items-center justify-center rounded-xl border border-white/10 text-neutral-200 disabled:opacity-35"
      >
        <Plus className="size-5" aria-hidden />
      </button>
      {mudou && (
        <button
          type="button"
          disabled={ocupado}
          onClick={() => executar(() => ajustarCreditosAction({ id: a.id, saldo }), `Saldo de ${a.nome.split(' ')[0]}: ${saldo} crédito(s)`)}
          className={`${btnAcao} ml-auto h-11 bg-cout-gold text-black`}
        >
          <Save className="size-4" aria-hidden /> Salvar
        </button>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Planos: criar, editar, ativar/desativar                              */
/* ------------------------------------------------------------------ */

function GestaoPlanos({ planos, servicos }: { planos: Plano[]; servicos: ServicoAvulso[] }) {
  const [form, setForm] = useState<'novo' | Plano | null>(null);
  return (
    <section>
      <TituloSecao>Planos mensais</TituloSecao>
      <ul className="space-y-2">
        {planos.map((p) => (
          <li key={p.id} className={`${card} flex items-center gap-3 p-3 ${p.ativo ? '' : 'opacity-60'}`}>
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl text-black" style={{ backgroundColor: p.cor }} aria-hidden>
              <Crown className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-neutral-100">
                {p.nome} {!p.ativo && <span className="text-xs font-normal text-neutral-400">(inativo)</span>}
              </p>
              <p className="text-xs break-words text-neutral-400">
                {formatarBRL(p.precoCentavos)} · {p.creditosPorCiclo} créditos · {descreverServicos(p.servicos, servicos)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setForm(p)}
              aria-label={`Editar plano ${p.nome}`}
              className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-white/10 text-neutral-200 hover:bg-white/5"
            >
              <Pencil className="size-5" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => setForm('novo')} className={`${btnSecondary} mt-3`}>
        <Plus className="size-5" aria-hidden /> Criar novo plano
      </button>
      <p className="mt-2 text-xs text-neutral-500">
        Mudanças de créditos valem a partir do próximo ciclo (confirmação ou renovação). Limite: 1 atendimento pelo plano por semana.
      </p>

      <Sheet open={!!form} onClose={() => setForm(null)} title={form === 'novo' ? 'Novo plano' : 'Editar plano'}>
        {form && (
          <FormPlano
            key={form === 'novo' ? 'novo' : form.id}
            plano={form === 'novo' ? undefined : form}
            servicos={servicos}
            onClose={() => setForm(null)}
          />
        )}
      </Sheet>
    </section>
  );
}

function FormPlano({ plano, servicos, onClose }: { plano?: Plano; servicos: ServicoAvulso[]; onClose: () => void }) {
  const { executar, ocupado } = usePainel();
  const [nome, setNome] = useState(plano?.nome ?? '');
  const [descricao, setDescricao] = useState(plano?.descricao ?? '');
  const [preco, setPreco] = useState(plano ? centavosParaTexto(plano.precoCentavos) : '');
  const [creditos, setCreditos] = useState(String(plano?.creditosPorCiclo ?? 4));
  const [inclusos, setInclusos] = useState<ServicoBase[]>(plano?.servicos ?? []);
  const [cor, setCor] = useState(plano?.cor ?? '#D4AF37');
  const [ativo, setAtivo] = useState(plano?.ativo ?? true);
  const [erro, setErro] = useState<string | null>(null);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (nome.trim().length < 2) return setErro('Informe o nome do plano.');
    const precoCentavos = paraCentavos(preco);
    if (!precoCentavos) return setErro('Informe o preço do plano.');
    const creditosPorCiclo = Number(creditos);
    if (!Number.isInteger(creditosPorCiclo) || creditosPorCiclo < 1 || creditosPorCiclo > 60) {
      return setErro('Créditos por ciclo: de 1 a 60.');
    }
    if (inclusos.length === 0) return setErro('Escolha ao menos um serviço incluso.');
    const ok = await executar(
      () =>
        salvarPlanoAction({
          id: plano?.id,
          nome: nome.trim(),
          descricao: descricao.trim() || undefined,
          precoCentavos,
          creditosPorCiclo,
          servicos: inclusos,
          cor,
          ativo,
        }),
      plano ? 'Plano atualizado' : 'Plano criado',
    );
    if (ok) onClose();
  }

  return (
    <form onSubmit={salvar} noValidate className="space-y-4 pb-2">
      <div>
        <label htmlFor="pl-nome" className={label}>
          Nome
        </label>
        <input id="pl-nome" className={input} value={nome} onChange={(e) => setNome(e.target.value)} maxLength={40} autoComplete="off" />
      </div>
      <div>
        <label htmlFor="pl-desc" className={label}>
          Descrição (opcional)
        </label>
        <textarea
          id="pl-desc"
          className={`${input} h-24 py-3`}
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
          maxLength={200}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <CampoPreco id="pl-preco" rotulo="Preço (30 dias)" valor={preco} onChange={setPreco} />
        <div>
          <label htmlFor="pl-cred" className={label}>
            Cortes/créditos
          </label>
          <input
            id="pl-cred"
            className={input}
            inputMode="numeric"
            value={creditos}
            onChange={(e) => setCreditos(e.target.value.replace(/\D/g, '').slice(0, 2))}
          />
        </div>
      </div>
      <div>
        <p className={label}>Serviços inclusos</p>
        <SeletorServicos valor={inclusos} onChange={setInclusos} catalogo={servicos} />
      </div>
      <div className="flex items-center gap-3">
        <label htmlFor="pl-cor" className="text-sm font-medium text-neutral-300">
          Cor do plano
        </label>
        <input
          id="pl-cor"
          type="color"
          value={cor}
          onChange={(e) => setCor(e.target.value)}
          className="h-12 w-16 cursor-pointer rounded-xl border border-white/10 bg-cout-black p-1"
        />
        <span className="font-mono text-sm text-neutral-400">{cor.toUpperCase()}</span>
      </div>
      <Interruptor
        ligado={ativo}
        onChange={setAtivo}
        rotulo={ativo ? 'Plano ativo' : 'Plano inativo'}
        descricao={ativo ? 'Aparece no site e aceita novas assinaturas.' : 'Some do site; assinantes atuais continuam.'}
      />
      {erro && (
        <p role="alert" className="text-sm text-red-400">
          {erro}
        </p>
      )}
      <div className="sticky bottom-0 -mx-5 bg-cout-graphite px-5 pt-2 pb-1">
        <button type="submit" disabled={ocupado} aria-busy={ocupado} className={btnPrimary}>
          <Save className="size-5" aria-hidden /> {ocupado ? 'Salvando…' : 'Salvar plano'}
        </button>
      </div>
    </form>
  );
}
