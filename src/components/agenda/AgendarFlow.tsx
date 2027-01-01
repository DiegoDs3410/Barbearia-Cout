'use client';

import {
  AlertCircle,
  Banknote,
  CalendarCheck,
  CalendarDays,
  Check,
  ChevronLeft,
  Clock,
  Crown,
  Gem,
  MessageCircle,
  QrCode,
  Phone,
  Scissors,
  TriangleAlert,
  User,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  agendarAction,
  consultarAssinanteAction,
  cotarAction,
  disponibilidadeAction,
  type Cotacao,
} from '@/app/actions/publico';
import { AssinanteBadge } from '@/components/agenda/AssinanteBadge';
import { usePreencherCliente } from '@/components/cliente/usePreencherCliente';
import { DayPicker, type DiaOpcao } from '@/components/agenda/DayPicker';
import { SlotGrid } from '@/components/agenda/SlotGrid';
import { PixPagamento } from '@/components/pix/PixPagamento';
import { btnPrimary, btnSecondary, card, input, label } from '@/components/ui/styles';
import { useDadosPublicos } from '@/components/useDadosPublicos';
import { formatarDataExtenso } from '@/lib/datetime';
import { formatarBRL } from '@/lib/money';
import { formatarWhatsapp, mascararTelefone, whatsappValido } from '@/lib/phone';
import { descreverServicos, servicosIndividuais } from '@/lib/plans';
import { linkWhatsappBarbearia } from '@/lib/whatsapp';
import type { DiaDisponivel, InfoAssinante, PagamentoPix } from '@/services/agenda';
import type { Agendamento, FormaPagamento, Resultado, ServicoAvulso, ServicoBase } from '@/types/models';

const DIAS_A_FRENTE = 21;
const PASSOS = ['WhatsApp', 'Serviços', 'Horário', 'Confirmar'] as const;
const ERRO_CONEXAO = 'Sem conexão com o servidor. Verifique a internet e tente de novo.';

/**
 * Busca no servidor sempre que `chave` muda (null = nada a buscar).
 * Só devolve o resultado da chave ATUAL — nunca mostra dados de uma consulta antiga.
 */
function useConsulta<T>(chave: string | null, buscar: () => Promise<Resultado<T>>) {
  const [res, setRes] = useState<{ chave: string; r: Resultado<T> } | null>(null);
  useEffect(() => {
    if (chave === null) return;
    let vivo = true;
    buscar()
      .catch((): Resultado<T> => ({ ok: false, erro: ERRO_CONEXAO }))
      .then((r) => vivo && setRes({ chave, r }));
    return () => {
      vivo = false;
    };
    // `buscar` depende só do que já está codificado em `chave`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);
  if (chave === null || !res || res.chave !== chave) return { carregando: chave !== null, dados: null, erro: null };
  return res.r.ok ? { carregando: false, dados: res.r.dados, erro: null } : { carregando: false, dados: null, erro: res.r.erro };
}

export function AgendarFlow() {
  const publicos = useDadosPublicos();
  const [passo, setPasso] = useState(1);
  const [telefone, setTelefone] = useState('');
  const [servicos, setServicos] = useState<ServicoBase[]>([]);
  const [data, setData] = useState('');
  const [hora, setHora] = useState('');
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [confirmado, setConfirmado] = useState<{
    ag: Agendamento;
    pagamento: PagamentoPix | null;
    planoNome?: string;
  } | null>(null);
  /** Muda para forçar nova leitura dos horários (ex.: horário tomado por outra pessoa). */
  const [rodada, setRodada] = useState(0);
  const [forma, setForma] = useState<FormaPagamento>('PIX');
  /** undefined = carregando; null = sem login (ex.: proxy desligado). */
  /** Com login, o WhatsApp já é conhecido: começa direto nos serviços. */
  const cliente = usePreencherCliente(setNome, setTelefone, () => setPasso((p) => Math.max(p, 2)));
  const logado = !!cliente;
  const primeiroPasso = logado ? 2 : 1;

  const telefoneOk = whatsappValido(telefone);
  const chaveServicos = servicos.join('+');
  const catalogo = publicos.estado === 'ok' ? publicos.dados.servicos : [];
  const individuais = servicosIndividuais(catalogo);

  // Leituras no servidor (preço, crédito e vagas nunca são calculados no navegador).
  const assinanteQ = useConsulta<InfoAssinante | null>(telefoneOk ? telefone : null, () =>
    consultarAssinanteAction(telefone),
  );
  const vagasQ = useConsulta<DiaDisponivel[]>(
    passo >= 3 && servicos.length ? `${chaveServicos}|${rodada}` : null,
    () => disponibilidadeAction({ servicos, dias: DIAS_A_FRENTE }),
  );
  const vagas = vagasQ.dados;
  // Ao entrar no passo 3, seleciona o primeiro dia com vaga.
  const dataEfetiva = data || vagas?.find((d) => d.horarios.length > 0)?.data || '';
  // Com a data escolhida, a cotação aplica a trava de 1 atendimento do plano por semana.
  const dataCotacao = passo >= 3 ? dataEfetiva : '';
  const cotacaoQ = useConsulta<Cotacao>(
    telefoneOk && servicos.length ? `${telefone}|${chaveServicos}|${dataCotacao}` : null,
    () => cotarAction({ whatsapp: telefone, servicos, data: dataCotacao || undefined }),
  );

  const assinante = assinanteQ.dados;
  const cotacao = cotacaoQ.dados?.preco ?? null;
  const duracao = cotacaoQ.dados?.duracaoMin ?? 0;
  const turnos = publicos.estado === 'ok' ? publicos.dados.turnos : [];
  const whatsappOficial = publicos.estado === 'ok' ? publicos.dados.whatsappOficial : undefined;
  const nomeBarbearia = publicos.estado === 'ok' ? publicos.dados.nome : '';
  const reservaMin = publicos.estado === 'ok' ? publicos.dados.reservaPagamentoMin : 30;
  const dias: DiaOpcao[] = (vagas ?? []).map((d) => ({ data: d.data, fechado: d.fechado, vagas: d.horarios.length }));
  const horarios = vagas?.find((d) => d.data === dataEfetiva)?.horarios ?? [];

  const usaPlano = !!cotacao?.assinaturaId;
  const limiteSemanal = cotacao?.motivoSemPlano === 'LIMITE_SEMANAL';
  const pagaPix = !!cotacao && cotacao.valorCentavos > 0;

  /* ---------------- ações ---------------- */

  function irPara(n: number) {
    setErro(null);
    setPasso(n);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function alternarServico(s: ServicoBase) {
    setHora('');
    const ordem = individuais.map((i) => i.componentes[0]);
    setServicos((atual) => (atual.includes(s) ? atual.filter((x) => x !== s) : ordem.filter((x) => x === s || atual.includes(x))));
  }

  function avancar() {
    if (passo === 1) {
      if (!telefoneOk) return setErro('Informe um WhatsApp válido com DDD.');
      return irPara(2);
    }
    if (passo === 2) {
      if (!servicos.length) return setErro('Escolha pelo menos um serviço.');
      if (!cotacao) return setErro(cotacaoQ.erro ?? 'Calculando o valor…');
      return irPara(3);
    }
    if (passo === 3) {
      if (!dataEfetiva || !hora) return setErro('Escolha a data e o horário.');
      setData(dataEfetiva);
      if (!nome && assinante) setNome(assinante.nome);
      return irPara(4);
    }
    if (passo === 4) void confirmar();
  }

  async function confirmar() {
    if (enviando) return;
    setErro(null);
    setEnviando(true);
    try {
      const r = await agendarAction({
        data: dataEfetiva,
        hora,
        nome,
        whatsapp: telefone,
        servicos,
        ...(pagaPix ? { formaPagamento: forma } : {}),
      });
      if (r.ok) {
        const ag = r.dados.agendamento;
        setConfirmado({ ag, pagamento: r.dados.pagamento, planoNome: ag.assinaturaId ? assinante?.planoNome : undefined });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (/disponível|por semana/i.test(r.erro)) {
        setHora('');
        setRodada((n) => n + 1);
        setPasso(3);
      }
      setErro(r.erro);
    } catch {
      setErro(ERRO_CONEXAO);
    } finally {
      setEnviando(false);
    }
  }

  /* ---------------- render ---------------- */

  if (publicos.estado === 'carregando' || cliente === undefined) {
    return <div className="mx-auto h-64 w-full max-w-md animate-pulse rounded-2xl bg-cout-graphite" />;
  }
  if (publicos.estado === 'erro') {
    return (
      <div className={`${card} mx-auto w-full max-w-md p-5 text-center`}>
        <p className="text-neutral-200">Não foi possível carregar a agenda agora.</p>
        <button type="button" onClick={publicos.tentarDeNovo} className={`${btnSecondary} mt-4`}>
          Tentar de novo
        </button>
      </div>
    );
  }

  if (confirmado) {
    if (confirmado.pagamento) {
      return (
        <AguardandoPagamento ag={confirmado.ag} pagamento={confirmado.pagamento} catalogo={catalogo} nomeBarbearia={nomeBarbearia} />
      );
    }
    if (confirmado.ag.status === 'PENDENTE_PAGAMENTO') {
      return (
        <AguardandoConfirmacao ag={confirmado.ag} catalogo={catalogo} whatsappOficial={whatsappOficial} nomeBarbearia={nomeBarbearia} />
      );
    }
    return (
      <Sucesso
        ag={confirmado.ag}
        planoNome={confirmado.planoNome}
        whatsappOficial={whatsappOficial}
        catalogo={catalogo}
        nomeBarbearia={nomeBarbearia}
      />
    );
  }

  const podeAvancar =
    !enviando &&
    ((passo === 1 && telefoneOk) ||
      (passo === 2 && servicos.length > 0 && !!cotacao) ||
      (passo === 3 && !!dataEfetiva && !!hora) ||
      (passo === 4 && nome.trim().length >= 2));

  return (
    <div className="mx-auto w-full max-w-md pb-32">
      {/* Progresso */}
      <div className="mb-6">
        <div className="flex items-center gap-2">
          {passo > primeiroPasso ? (
            <button
              type="button"
              onClick={() => irPara(passo - 1)}
              aria-label="Voltar para o passo anterior"
              className="-ml-2 flex size-11 items-center justify-center rounded-full text-neutral-300 hover:bg-white/5"
            >
              <ChevronLeft className="size-6" aria-hidden />
            </button>
          ) : null}
          <p className="text-sm text-neutral-400">
            Passo <span className="font-semibold text-cout-gold">{passo - primeiroPasso + 1}</span> de{' '}
            {PASSOS.length - primeiroPasso + 1} · <span className="text-neutral-200">{PASSOS[passo - 1]}</span>
          </p>
        </div>
        <div className={`mt-3 grid gap-1.5 ${logado ? 'grid-cols-3' : 'grid-cols-4'}`} aria-hidden>
          {PASSOS.slice(primeiroPasso - 1).map((p, i) => (
            <div key={p} className={`h-1.5 rounded-full ${i + primeiroPasso <= passo ? 'bg-cout-gold' : 'bg-white/10'}`} />
          ))}
        </div>
      </div>

      {/* Passo 1 — WhatsApp */}
      {passo === 1 && (
        <section className="space-y-5">
          <div>
            <h1 className="text-2xl font-bold">Qual é o seu WhatsApp?</h1>
            <p className="mt-1 text-sm text-neutral-400">Usamos para confirmar o horário e reconhecer seu plano.</p>
          </div>
          <div>
            <label htmlFor="ag-whats" className={label}>
              WhatsApp com DDD
            </label>
            <div className="relative">
              <Phone className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-neutral-500" aria-hidden />
              <input
                id="ag-whats"
                className={`${input} pl-12 text-lg tracking-wide`}
                value={telefone}
                onChange={(e) => setTelefone(mascararTelefone(e.target.value))}
                onKeyDown={(e) => e.key === 'Enter' && avancar()}
                inputMode="tel"
                autoComplete="tel-national"
                placeholder="(33) 99999-9999"
                autoFocus
              />
            </div>
          </div>

          {telefoneOk && assinanteQ.carregando && (
            <div className="h-20 animate-pulse rounded-2xl bg-cout-graphite" aria-busy="true" aria-label="Verificando plano" />
          )}
          {telefoneOk && assinante && <AssinanteBadge info={assinante} />}
          {telefoneOk && !assinanteQ.carregando && !assinante && !assinanteQ.erro && (
            <div className={`${card} flex items-center gap-3 p-4`}>
              <Crown className="size-5 shrink-0 text-cout-gold" aria-hidden />
              <p className="text-sm text-neutral-300">
                Você ainda não tem plano ativo.{' '}
                <Link href="/planos" className="font-semibold text-cout-gold underline-offset-2 hover:underline">
                  Conheça os planos
                </Link>{' '}
                e economize.
              </p>
            </div>
          )}
        </section>
      )}

      {/* Passo 2 — Serviços */}
      {passo === 2 && (
        <section className="space-y-5">
          <div>
            {cliente && <p className="mb-1 text-sm text-neutral-400">Olá, {cliente.nome.split(' ')[0]}!</p>}
            <h1 className="text-2xl font-bold">Quais serviços?</h1>
            <p className="mt-1 text-sm text-neutral-400">Toque para escolher um ou mais.</p>
          </div>
          {cliente?.vip && (
            <div className={`${card} flex items-center gap-3 border-cout-gold/40 p-4`}>
              <Gem className="size-5 shrink-0 text-cout-gold" aria-hidden />
              <p className="text-sm font-semibold text-cout-gold">Cliente VIP</p>
            </div>
          )}
          {logado && assinante && <AssinanteBadge info={assinante} />}
          {logado && !assinanteQ.carregando && !assinante && (
            <p className="text-sm text-neutral-400">
              Já assinou um plano?{' '}
              <Link href="/planos#codigo" className="font-semibold text-cout-gold underline-offset-2 hover:underline">
                Digite o código do plano
              </Link>
              .
            </p>
          )}
          {assinante && <AssinanteBadge info={assinante} compacto />}

          <div className="space-y-3">
            {individuais.map((item) => {
              const s = item.componentes[0];
              const ativo = servicos.includes(s);
              const incluso = !!assinante && assinante.servicosPlano.includes(s) && assinante.creditosRestantes > 0;
              return (
                <button
                  key={s}
                  type="button"
                  role="checkbox"
                  aria-checked={ativo}
                  onClick={() => alternarServico(s)}
                  className={`flex min-h-16 w-full items-center gap-3 rounded-2xl border p-4 text-left transition ${
                    ativo ? 'border-cout-gold bg-cout-gold/10' : 'border-white/10 bg-cout-graphite hover:border-white/25'
                  }`}
                >
                  <span
                    className={`flex size-6 shrink-0 items-center justify-center rounded-md border ${
                      ativo ? 'border-cout-gold bg-cout-gold text-black' : 'border-white/25'
                    }`}
                  >
                    {ativo && <Check className="size-4" aria-hidden />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold break-words text-neutral-100">{item.nome}</span>
                    {item.descricao && <span className="block text-xs break-words text-neutral-400">{item.descricao}</span>}
                    <span className="block text-xs text-neutral-500">{item.duracaoMin} min</span>
                  </span>
                  {incluso ? (
                    <span
                      className="shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold text-black"
                      style={{ backgroundColor: assinante!.cor }}
                    >
                      No plano
                    </span>
                  ) : (
                    <span className="shrink-0 font-semibold text-neutral-200">{formatarBRL(item.precoCentavos)}</span>
                  )}
                </button>
              );
            })}
          </div>

          {servicos.length > 0 && !cotacao && (
            <div className={`${card} p-4 text-sm text-neutral-400`} aria-live="polite">
              {cotacaoQ.erro ?? 'Calculando o valor…'}
            </div>
          )}
          {cotacao && (
            <div className={`${card} p-4`} aria-live="polite">
              {usaPlano && cotacao.inclusos.length > 0 && (
                <p className="flex justify-between gap-3 text-sm text-neutral-300">
                  <span>Coberto pelo plano: {descreverServicos(cotacao.inclusos, catalogo)}</span>
                  <span className="text-neutral-500">{formatarBRL(0)}</span>
                </p>
              )}
              {usaPlano && cotacao.cobrados.length > 0 && (
                <p className="mt-1 flex justify-between gap-3 text-sm text-neutral-300">
                  <span>Extra: {descreverServicos(cotacao.cobrados, catalogo)}</span>
                  <span>{formatarBRL(cotacao.valorCentavos)}</span>
                </p>
              )}
              {!usaPlano && cotacao.cobrados.length > 1 && (
                <p className="text-sm text-neutral-400">{descreverServicos(cotacao.cobrados, catalogo)}</p>
              )}
              <div className={`flex items-end justify-between ${usaPlano || cotacao.cobrados.length > 1 ? 'mt-3 border-t border-white/5 pt-3' : ''}`}>
                <div>
                  <p className="text-sm text-neutral-400">Total a pagar</p>
                  <p className="flex items-center gap-1 text-xs text-neutral-500">
                    <Clock className="size-3.5" aria-hidden /> {duracao} min
                  </p>
                </div>
                <p className={`text-3xl font-extrabold tabular-nums ${cotacao.valorCentavos === 0 ? 'text-cout-gold' : 'text-neutral-100'}`}>
                  {formatarBRL(cotacao.valorCentavos)}
                </p>
              </div>
              {usaPlano && (
                <p className="mt-2 text-xs text-neutral-500">
                  Usa 1 crédito do plano, descontado só quando o atendimento for concluído. Limite:{' '}
                  {assinante?.limiteSemanal ?? 1} atendimento por semana (seg a dom).
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {/* Passo 3 — Data e horário */}
      {passo === 3 && (
        <section className="space-y-5">
          <div>
            <h1 className="text-2xl font-bold">Escolha o dia e horário</h1>
            <p className="mt-1 text-sm text-neutral-400">
              Mostrando apenas horários livres para {descreverServicos(servicos, catalogo).toLowerCase()} ({duracao} min).
            </p>
          </div>
          {limiteSemanal && <AvisoLimiteSemanal />}
          {vagasQ.erro && (
            <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm text-red-300">
              {vagasQ.erro}{' '}
              <button type="button" onClick={() => setRodada((n) => n + 1)} className="min-h-11 font-semibold underline">
                Tentar de novo
              </button>
            </p>
          )}
          {!vagas && !vagasQ.erro && (
            <div className="space-y-3" aria-busy="true" aria-label="Carregando horários">
              <div className="h-20 animate-pulse rounded-2xl bg-cout-graphite" />
              <div className="h-40 animate-pulse rounded-2xl bg-cout-graphite" />
            </div>
          )}
          {vagas && (
          <DayPicker
            dias={dias}
            selecionado={dataEfetiva}
            onSelect={(d) => {
              setData(d);
              setHora('');
              setErro(null);
            }}
          />
          )}
          {vagas && dataEfetiva && (
            <div>
              <p className="mb-3 font-semibold text-neutral-100 first-letter:uppercase">{formatarDataExtenso(dataEfetiva)}</p>
              <SlotGrid
                horarios={horarios}
                turnos={turnos}
                selecionado={hora}
                onSelect={(h) => {
                  setHora(h);
                  setErro(null);
                }}
              />
            </div>
          )}
        </section>
      )}

      {/* Passo 4 — Nome e resumo */}
      {passo === 4 && cotacao && (
        <section className="space-y-5">
          <div>
            <h1 className="text-2xl font-bold">Confirme seu horário</h1>
            <p className="mt-1 text-sm text-neutral-400">Confira os dados antes de confirmar.</p>
          </div>
          {!logado && (
            <div>
              <label htmlFor="ag-nome" className={label}>
                Seu nome
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-neutral-500" aria-hidden />
                <input
                  id="ag-nome"
                  className={`${input} pl-12`}
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  autoComplete="name"
                  placeholder="Nome e sobrenome"
                />
              </div>
            </div>
          )}

          <dl className={`${card} divide-y divide-white/5`}>
            <Linha icone={<CalendarDays className="size-5" aria-hidden />} termo="Data">
              <span className="inline-block first-letter:uppercase">{formatarDataExtenso(data)}</span>
            </Linha>
            <Linha icone={<Clock className="size-5" aria-hidden />} termo="Horário">
              {hora} <span className="text-neutral-500">({duracao} min)</span>
            </Linha>
            <Linha icone={<Scissors className="size-5" aria-hidden />} termo="Serviços">
              {descreverServicos(servicos, catalogo)}
            </Linha>
            {logado && (
              <Linha icone={<User className="size-5" aria-hidden />} termo="Nome">
                {nome}
              </Linha>
            )}
            <Linha icone={<Phone className="size-5" aria-hidden />} termo="WhatsApp">
              {formatarWhatsapp(telefone)}
            </Linha>
            {usaPlano && assinante && (
              <Linha icone={<Crown className="size-5" aria-hidden />} termo="Plano">
                <span style={{ color: assinante.cor }}>{assinante.planoNome}</span>{' '}
                <span className="text-neutral-500">· usa 1 crédito</span>
              </Linha>
            )}
            <div className="flex items-center justify-between px-4 py-4">
              <dt className="text-neutral-400">Total</dt>
              <dd className={`text-2xl font-extrabold ${cotacao.valorCentavos === 0 ? 'text-cout-gold' : 'text-neutral-100'}`}>
                {formatarBRL(cotacao.valorCentavos)}
              </dd>
            </div>
          </dl>
          {limiteSemanal && <AvisoLimiteSemanal />}
          {pagaPix ? (
            <>
              <fieldset>
                <legend className={label}>Como você vai pagar?</legend>
                <div className="grid grid-cols-2 gap-2">
                  <OpcaoPagamento ativo={forma === 'PIX'} onClick={() => setForma('PIX')} icone={<QrCode className="size-5" aria-hidden />}>
                    Pix agora
                  </OpcaoPagamento>
                  <OpcaoPagamento
                    ativo={forma === 'DINHEIRO'}
                    onClick={() => setForma('DINHEIRO')}
                    icone={<Banknote className="size-5" aria-hidden />}
                  >
                    Dinheiro na barbearia
                  </OpcaoPagamento>
                </div>
              </fieldset>
              <p className="flex items-start gap-2 rounded-xl border border-cout-gold/30 bg-cout-gold/5 p-3 text-sm text-neutral-300">
                <Clock className="mt-0.5 size-4 shrink-0 text-cout-gold" aria-hidden />
                <span>
                  {forma === 'PIX'
                    ? `Na próxima tela você paga com Pix. O horário fica reservado por ${reservaMin} minutos e é confirmado assim que o pagamento for conferido.`
                    : 'Você paga na barbearia. O horário fica reservado e o barbeiro confirma pelo WhatsApp.'}
                </span>
              </p>
            </>
          ) : (
            <p className="text-xs text-neutral-500">Coberto pelo plano — não há nada a pagar.</p>
          )}
        </section>
      )}

      {erro && (
        <p role="alert" className="mt-5 flex items-start gap-2 rounded-xl bg-red-500/10 p-3 text-sm text-red-300">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden /> {erro}
        </p>
      )}

      {/* Barra de ação fixa (alcance do polegar) */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-white/10 bg-cout-black/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto flex max-w-md items-center gap-3">
          {cotacao && passo >= 2 && (
            <div className="shrink-0">
              <p className="text-[11px] text-neutral-500">Total</p>
              <p className={`text-lg font-bold tabular-nums ${cotacao.valorCentavos === 0 ? 'text-cout-gold' : ''}`}>
                {formatarBRL(cotacao.valorCentavos)}
              </p>
            </div>
          )}
          <button type="button" onClick={avancar} disabled={!podeAvancar} aria-busy={enviando} className={btnPrimary}>
            {passo === 4 && enviando ? (
              <span className="whitespace-nowrap">Confirmando…</span>
            ) : passo === 4 ? (
              <>
                <CalendarCheck className="hidden size-5 min-[400px]:block" aria-hidden />
                <span className="text-center leading-tight">
                  {!pagaPix ? 'Confirmar agendamento' : forma === 'PIX' ? 'Reservar e pagar com Pix' : 'Pedir horário'}
                </span>
              </>
            ) : (
              'Continuar'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

function OpcaoPagamento({
  ativo,
  onClick,
  icone,
  children,
}: {
  ativo: boolean;
  onClick: () => void;
  icone: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={ativo}
      onClick={onClick}
      className={`flex min-h-14 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold transition ${
        ativo ? 'border-cout-gold bg-cout-gold/10 text-cout-gold' : 'border-white/10 text-neutral-300 hover:bg-white/5'
      }`}
    >
      {icone}
      <span className="text-left leading-tight">{children}</span>
    </button>
  );
}

function Linha({ icone, termo, children }: { icone: React.ReactNode; termo: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 px-4 py-3">
      <span className="mt-0.5 text-cout-gold">{icone}</span>
      <div className="min-w-0 flex-1">
        <dt className="text-xs text-neutral-500">{termo}</dt>
        <dd className="text-neutral-100">{children}</dd>
      </div>
    </div>
  );
}

function AvisoLimiteSemanal() {
  return (
    <p role="status" className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-100">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-300" aria-hidden />
      <span>
        Seu plano permite 1 atendimento por semana (segunda a domingo) e você já tem um nesta semana. Escolha um dia
        de outra semana para usar o plano, ou siga como avulso pagando o valor abaixo.
      </span>
    </p>
  );
}

function horaDe(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date(iso));
}

/** Avulso reservado: Pix + comprovante. Só vira "agendado" quando o barbeiro confirmar. */
function AguardandoPagamento({
  ag,
  pagamento,
  catalogo,
  nomeBarbearia,
}: {
  ag: Agendamento;
  pagamento: PagamentoPix;
  catalogo: ServicoAvulso[];
  nomeBarbearia: string;
}) {
  const ate = horaDe(pagamento.expiraEm);
  return (
    <div className="mx-auto w-full max-w-md pb-8">
      <div className="text-center">
        <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-amber-500/15 text-amber-300">
          <Clock className="size-8" aria-hidden />
        </div>
        <h1 className="mt-4 text-2xl font-bold">Falta pouco! Pague o Pix</h1>
        <p className="mt-2 text-sm text-neutral-400">
          Seu horário está <strong className="text-neutral-200">reservado até {ate}</strong>. Ele só fica garantido
          depois que o pagamento for confirmado.
        </p>
      </div>

      <div className={`${card} mt-5 flex items-center justify-between gap-3 p-4`}>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-neutral-100 first-letter:uppercase">{formatarDataExtenso(ag.data)}</p>
          <p className="text-2xl font-extrabold text-cout-gold tabular-nums">{ag.hora}</p>
          <p className="text-xs break-words text-neutral-400">{descreverServicos(ag.servicos, catalogo)}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-xs text-neutral-500">Valor</p>
          <p className="text-xl font-bold text-neutral-100">{formatarBRL(pagamento.valorCentavos)}</p>
        </div>
      </div>

      <ol className="my-5 space-y-1 text-sm text-neutral-300">
        <li>1. Pague pelo app do seu banco (QR Code ou Copia e Cola).</li>
        <li>2. Envie o comprovante no WhatsApp.</li>
        <li>3. Pronto: o barbeiro confirma e seu horário fica garantido.</li>
      </ol>

      <PixPagamento
        pixPayload={pagamento.pixPayload}
        linkComprovante={pagamento.linkComprovante}
        valorCentavos={pagamento.valorCentavos}
        recebedor={nomeBarbearia || undefined}
      />

      <p className="mt-4 text-xs text-neutral-500">
        Se o pagamento não for confirmado até {ate}, o horário volta a ficar livre para outros clientes.
      </p>
      <Link href="/" className={`${btnSecondary} mt-5`}>
        Voltar ao início
      </Link>
    </div>
  );
}

function Sucesso({
  ag,
  planoNome,
  whatsappOficial,
  catalogo,
  nomeBarbearia,
}: {
  ag: Agendamento;
  planoNome?: string;
  whatsappOficial?: string;
  catalogo: ServicoAvulso[];
  nomeBarbearia: string;
}) {
  const mensagem =
    `Olá! Acabei de agendar pelo site da ${nomeBarbearia}.\n` +
    `Nome: ${ag.nome}\n` +
    `Data: ${formatarDataExtenso(ag.data)}\n` +
    `Horário: ${ag.hora}\n` +
    `Serviços: ${descreverServicos(ag.servicos, catalogo)}\n` +
    `Valor: ${formatarBRL(ag.valorCentavos)}` +
    (planoNome ? ` (Plano ${planoNome})` : '') +
    `\nWhatsApp: ${formatarWhatsapp(ag.whatsapp)}`;

  return (
    <div className="mx-auto w-full max-w-md text-center">
      <div className="mx-auto flex size-20 items-center justify-center rounded-full bg-cout-gold/15 text-cout-gold">
        <CalendarCheck className="size-10" aria-hidden />
      </div>
      <h1 className="mt-5 text-2xl font-bold">Horário agendado!</h1>
      <p className="mt-2 text-neutral-400">Te esperamos, {ag.nome.split(' ')[0]}.</p>

      <div className={`${card} mt-6 p-5 text-left`}>
        <p className="font-semibold text-neutral-100 first-letter:uppercase">{formatarDataExtenso(ag.data)}</p>
        <p className="text-3xl font-extrabold text-cout-gold tabular-nums">{ag.hora}</p>
        <p className="mt-2 text-sm break-words text-neutral-300">{descreverServicos(ag.servicos, catalogo)}</p>
        <p className="mt-1 text-sm text-neutral-400">
          {formatarBRL(ag.valorCentavos)}
          {planoNome ? ` · Plano ${planoNome}` : ''}
        </p>
      </div>

      <div className="mt-6 space-y-3">
        {/* WhatsApp abre o app/conversa: única navegação externa (nova aba). */}
        <a href={linkWhatsappBarbearia(mensagem, whatsappOficial)} target="_blank" rel="noopener noreferrer" className={`${btnPrimary} px-3 text-center leading-tight`}>
          <MessageCircle className="size-5" aria-hidden /> Enviar confirmação no WhatsApp
        </a>
        <Link href="/" className={btnSecondary}>
          Voltar ao início
        </Link>
      </div>
      <p className="mt-4 text-xs text-neutral-500">
        Precisa remarcar ou cancelar? Fale com a gente pelo WhatsApp.
      </p>
    </div>
  );
}

/** Avulso em dinheiro: horário reservado até o barbeiro confirmar. */
function AguardandoConfirmacao({
  ag,
  catalogo,
  whatsappOficial,
  nomeBarbearia,
}: {
  ag: Agendamento;
  catalogo: ServicoAvulso[];
  whatsappOficial?: string;
  nomeBarbearia: string;
}) {
  const mensagem =
    `Olá! Pedi um horário pelo site da ${nomeBarbearia} e vou pagar em dinheiro.\n` +
    `Nome: ${ag.nome}\n` +
    `Data: ${formatarDataExtenso(ag.data)}\n` +
    `Horário: ${ag.hora}\n` +
    `Serviços: ${descreverServicos(ag.servicos, catalogo)}\n` +
    `Valor: ${formatarBRL(ag.valorCentavos)}`;
  return (
    <div className="mx-auto w-full max-w-md text-center">
      <div className="mx-auto flex size-20 items-center justify-center rounded-full bg-amber-500/15 text-amber-300">
        <Clock className="size-10" aria-hidden />
      </div>
      <h1 className="mt-5 text-2xl font-bold">Pedido enviado!</h1>
      <p className="mt-2 text-neutral-400">
        Seu horário está reservado. O barbeiro vai confirmar, e o pagamento de {formatarBRL(ag.valorCentavos)} é na
        barbearia.
      </p>

      <div className={`${card} mt-6 p-5 text-left`}>
        <p className="font-semibold text-neutral-100 first-letter:uppercase">{formatarDataExtenso(ag.data)}</p>
        <p className="text-3xl font-extrabold text-cout-gold tabular-nums">{ag.hora}</p>
        <p className="mt-2 text-sm break-words text-neutral-300">{descreverServicos(ag.servicos, catalogo)}</p>
        <p className="mt-1 text-sm text-neutral-400">{formatarBRL(ag.valorCentavos)} · dinheiro</p>
      </div>

      <div className="mt-6 space-y-3">
        <a
          href={linkWhatsappBarbearia(mensagem, whatsappOficial)}
          target="_blank"
          rel="noopener noreferrer"
          className={`${btnPrimary} px-3 text-center leading-tight`}
        >
          <MessageCircle className="size-5" aria-hidden /> Avisar o barbeiro no WhatsApp
        </a>
        <Link href="/" className={btnSecondary}>
          Voltar ao início
        </Link>
      </div>
    </div>
  );
}
