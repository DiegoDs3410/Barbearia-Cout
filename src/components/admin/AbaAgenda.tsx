'use client';

import { Ban, Check, CornerDownRight, Crown, Lock, Plus, Repeat, UserX, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Sheet } from '@/components/ui/Sheet';
import { btnPrimary, card, input, label } from '@/components/ui/styles';
import { formatarData, hojeNaBarbearia } from '@/lib/datetime';
import { formatarBRL } from '@/lib/money';
import { formatarWhatsapp, mascararTelefone, whatsappValido } from '@/lib/phone';
import {
  agendaDoDiaAction,
  cancelarAgendamentoAction,
  concluirAgendamentoAction,
  encaixarAction,
  liberarFixoNaDataAction,
  marcarFaltaAction,
  previaEncaixeAction,
  type DadosAgendaDia,
  type PreviaEncaixe,
} from '@/app/actions/admin';
import type { Turno } from '@/lib/config';
import { descreverServicos } from '@/lib/plans';
import type { ItemLinhaTempo } from '@/services/agenda';
import type { Agendamento, Bloqueio, ServicoBase } from '@/types/models';
import {
  BotaoWhatsapp,
  btnAcao,
  EstadoCarregamento,
  Etiqueta,
  SeletorData,
  SeletorServicos,
  TituloSecao,
  useDadosAdmin,
  usePainel,
  Vazio,
} from './ui';

type InfoDia = Pick<DadosAgendaDia, 'assinaturas' | 'planos' | 'turnos'>;

export function AbaAgenda() {
  const [data, setData] = useState(hojeNaBarbearia);
  const [encaixe, setEncaixe] = useState<{ hora?: string } | null>(null);
  const estado = useDadosAdmin(`agenda|${data}`, () => agendaDoDiaAction(data));

  return (
    <div className="space-y-5">
      <SeletorData data={data} onChange={setData} />
      {estado.estado === 'ok' ? (
        <ConteudoDia data={data} dados={estado.dados} onEncaixar={(hora) => setEncaixe({ hora })} onNovo={() => setEncaixe({})} />
      ) : (
        <EstadoCarregamento estado={estado} />
      )}
      <EncaixeSheet
        aberto={!!encaixe}
        data={data}
        horaInicial={encaixe?.hora}
        onClose={() => setEncaixe(null)}
      />
    </div>
  );
}

function ConteudoDia({
  data,
  dados,
  onEncaixar,
  onNovo,
}: {
  data: string;
  dados: DadosAgendaDia;
  onEncaixar: (hora: string) => void;
  onNovo: () => void;
}) {
  const { linha, doDia } = dados;
  const naLinha = new Set(linha.map((i) => i.agendamento?.id).filter(Boolean));
  const foraDaGrade = doDia.filter((a) => (a.status === 'AGENDADO' || a.status === 'CONCLUIDO') && !naLinha.has(a.id));
  const encerrados = doDia.filter((a) => a.status === 'CANCELADO' || a.status === 'FALTOU');

  const ativos = doDia.filter((a) => a.status === 'AGENDADO');
  const livres = linha.filter((i) => i.status === 'LIVRE').length;
  const aReceber = doDia
    .filter((a) => a.status === 'AGENDADO' || a.status === 'CONCLUIDO')
    .reduce((t, a) => t + a.valorCentavos, 0);

  return (
    <>
      <div className="grid grid-cols-3 gap-2 text-center">
        <Resumo valor={String(ativos.length)} rotulo="a atender" />
        <Resumo valor={String(livres)} rotulo="livres" />
        <Resumo valor={formatarBRL(aReceber)} rotulo="no dia" />
      </div>

      <button type="button" onClick={onNovo} className={btnPrimary}>
        <Plus className="size-5" aria-hidden /> Novo Encaixe
      </button>

      <section>
        <TituloSecao>Linha do tempo</TituloSecao>
        {linha.length === 0 ? (
          <Vazio>Barbearia fechada neste dia (pela grade padrão).</Vazio>
        ) : (
          <ol className="space-y-2">
            {linha.map((item) => (
              <li key={item.hora}>
                <LinhaItem item={item} data={data} info={dados} onEncaixar={onEncaixar} />
              </li>
            ))}
          </ol>
        )}
      </section>

      {foraDaGrade.length > 0 && (
        <section>
          <TituloSecao>Fora da grade</TituloSecao>
          <div className="space-y-2">
            {foraDaGrade.map((a) => (
              <CartaoAtendimento key={a.id} ag={a} info={dados} />
            ))}
          </div>
        </section>
      )}

      {encerrados.length > 0 && (
        <section>
          <TituloSecao>Cancelados e faltas</TituloSecao>
          <ul className="space-y-2">
            {encerrados.map((a) => (
              <li key={a.id} className={`${card} flex items-center gap-3 p-3 opacity-70`}>
                <span className="w-12 font-mono text-sm text-neutral-400">{a.hora}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-neutral-300 line-through">{a.nome}</p>
                  <p className="text-xs text-neutral-500">{a.status === 'FALTOU' ? 'Faltou' : 'Cancelado'}</p>
                </div>
                <BotaoWhatsapp numero={a.whatsapp} compacto rotulo={`WhatsApp de ${a.nome}`} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Resumo({ valor, rotulo }: { valor: string; rotulo: string }) {
  return (
    <div className={`${card} px-2 py-3`}>
      <p className="truncate text-lg font-bold text-cout-gold">{valor}</p>
      <p className="text-xs text-neutral-400">{rotulo}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function descreverBloqueio(turnos: Turno[], b?: Bloqueio): string {
  if (!b) return 'Bloqueado';
  if (b.tipo === 'DIA') return 'Dia inteiro bloqueado';
  if (b.tipo === 'TURNO') {
    const t = turnos.find((x) => x.id === b.turno);
    return `Turno ${t?.nome ?? ''} bloqueado`;
  }
  return 'Horário bloqueado';
}

function LinhaItem({
  item,
  data,
  info,
  onEncaixar,
}: {
  item: ItemLinhaTempo;
  data: string;
  info: InfoDia;
  onEncaixar: (hora: string) => void;
}) {
  const { executar, ocupado } = usePainel();
  const hora = <span className="w-12 shrink-0 pt-3 font-mono text-sm font-semibold text-neutral-300">{item.hora}</span>;

  switch (item.status) {
    case 'LIVRE':
      return (
        <div className="flex gap-3">
          {hora}
          <button
            type="button"
            onClick={() => onEncaixar(item.hora)}
            className="flex min-h-12 flex-1 items-center justify-between rounded-2xl border border-dashed border-white/15 px-4 text-left text-sm text-neutral-400 transition hover:border-cout-gold/60 hover:text-cout-gold"
          >
            <span>Livre</span>
            <span className="flex items-center gap-1 text-xs font-semibold text-cout-gold">
              <Plus className="size-4" aria-hidden /> Encaixar
            </span>
          </button>
        </div>
      );

    case 'CONTINUACAO':
      return (
        <div className="flex gap-3">
          <span className="w-12 shrink-0 pt-2 font-mono text-xs text-neutral-500">{item.hora}</span>
          <p className="flex min-h-9 flex-1 items-center gap-2 rounded-xl bg-white/[0.03] px-4 text-xs text-neutral-500">
            <CornerDownRight className="size-4" aria-hidden /> continuação — {item.agendamento?.nome}
          </p>
        </div>
      );

    case 'BLOQUEADO':
      return (
        <div className="flex gap-3">
          {hora}
          <p className="flex min-h-12 flex-1 items-center gap-2 rounded-2xl border border-red-500/20 bg-red-500/5 px-4 text-sm text-red-300">
            <Lock className="size-4 shrink-0" aria-hidden />
            <span className="min-w-0">
              {descreverBloqueio(info.turnos, item.bloqueio)}
              {item.bloqueio?.motivo && <span className="text-red-300/60"> · {item.bloqueio.motivo}</span>}
            </span>
          </p>
        </div>
      );

    case 'FIXO': {
      const f = item.clienteFixo;
      return (
        <div className="flex gap-3">
          {hora}
          <div className="flex-1 rounded-2xl border border-sky-400/25 bg-sky-400/5 p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-semibold text-neutral-100">{f?.nome}</p>
                <Etiqueta className="mt-1 bg-sky-400/15 text-sky-300">
                  <Repeat className="size-3" aria-hidden /> Cliente fixo
                </Etiqueta>
                {f?.servicos?.length ? (
                  <p className="mt-1 text-xs text-neutral-400">{descreverServicos(f.servicos)}</p>
                ) : null}
              </div>
              {f?.whatsapp && <BotaoWhatsapp numero={f.whatsapp} compacto rotulo={`WhatsApp de ${f.nome}`} />}
            </div>
            {f && (
              <button
                type="button"
                disabled={ocupado}
                onClick={() =>
                  executar(
                    () => liberarFixoNaDataAction({ clienteFixoId: f.id, data }),
                    `Horário de ${f.nome} liberado só nesta data`,
                  )
                }
                className={`${btnAcao} mt-3 w-full border border-white/10 text-neutral-200 hover:bg-white/5`}
              >
                Liberar apenas nesta data
              </button>
            )}
          </div>
        </div>
      );
    }

    default:
      return (
        <div className="flex gap-3">
          {hora}
          <div className="min-w-0 flex-1">{item.agendamento && <CartaoAtendimento ag={item.agendamento} info={info} />}</div>
        </div>
      );
  }
}

function CartaoAtendimento({ ag, info }: { ag: Agendamento; info: InfoDia }) {
  const { executar, ocupado } = usePainel();
  const assinatura = ag.assinaturaId ? info.assinaturas[ag.assinaturaId] : undefined;
  const plano = assinatura ? info.planos.find((p) => p.id === assinatura.planoId) : undefined;
  const concluido = ag.status === 'CONCLUIDO';

  const mensagem = `Olá ${ag.nome.split(' ')[0]}! Passando para lembrar do seu horário na barbearia ${
    formatarData(ag.data, { weekday: 'long', day: '2-digit', month: '2-digit' })
  } às ${ag.hora}.`;

  return (
    <article
      className={`rounded-2xl border p-3 ${concluido ? 'border-emerald-500/25 bg-emerald-500/5' : 'bg-cout-graphite'}`}
      style={!concluido && plano ? { borderColor: `${plano.cor}55` } : undefined}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold text-neutral-100">{ag.nome}</p>
          <p className="text-xs text-neutral-400">
            {descreverServicos(ag.servicos)} · {ag.duracaoMin} min
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {plano ? (
              <span
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold text-black"
                style={{ backgroundColor: plano.cor }}
              >
                <Crown className="size-3" aria-hidden /> Assinante {plano.nome}
              </span>
            ) : (
              <Etiqueta className="bg-white/10 text-neutral-300">Avulso</Etiqueta>
            )}
            <span className="text-sm font-bold text-cout-gold">{formatarBRL(ag.valorCentavos)}</span>
            {assinatura && !concluido && (
              <span className="text-xs text-neutral-400">
                {assinatura.creditosRestantes} crédito{assinatura.creditosRestantes === 1 ? '' : 's'}
              </span>
            )}
            {concluido && (
              <Etiqueta className="bg-emerald-500/15 text-emerald-400">
                <Check className="size-3" aria-hidden /> Concluído{ag.creditoConsumido ? ' · −1 crédito' : ''}
              </Etiqueta>
            )}
          </div>
        </div>
        <BotaoWhatsapp numero={ag.whatsapp} mensagem={mensagem} compacto rotulo={`WhatsApp de ${ag.nome}`} />
      </div>

      {ag.status === 'AGENDADO' && (
        <div className="mt-3 grid grid-cols-[1fr_auto_auto] gap-2">
          <button
            type="button"
            disabled={ocupado}
            onClick={() =>
              executar(
                () => concluirAgendamentoAction(ag.id),
                ag.assinaturaId ? 'Concluído — 1 crédito descontado' : 'Atendimento concluído',
              )
            }
            className={`${btnAcao} bg-gradient-to-r from-cout-gold to-cout-amber text-black`}
          >
            <Check className="size-5" aria-hidden /> Concluir
          </button>
          <button
            type="button"
            disabled={ocupado}
            onClick={() => {
              if (confirm(`Marcar falta de ${ag.nome}? (não consome crédito)`)) executar(() => marcarFaltaAction(ag.id), 'Falta registrada');
            }}
            aria-label="Marcar falta"
            className={`${btnAcao} w-12 border border-white/10 px-0 text-neutral-300 hover:bg-white/5`}
          >
            <UserX className="size-5" aria-hidden />
          </button>
          <button
            type="button"
            disabled={ocupado}
            onClick={() => {
              if (confirm(`Cancelar o horário de ${ag.nome} às ${ag.hora}?`)) executar(() => cancelarAgendamentoAction(ag.id), 'Agendamento cancelado');
            }}
            className={`${btnAcao} border border-red-500/30 text-red-300 hover:bg-red-500/10`}
          >
            <X className="size-5" aria-hidden /> Cancelar
          </button>
        </div>
      )}
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* + Novo Encaixe                                                      */
/* ------------------------------------------------------------------ */

function EncaixeSheet({
  aberto,
  data,
  horaInicial,
  onClose,
}: {
  aberto: boolean;
  data: string;
  horaInicial?: string;
  onClose: () => void;
}) {
  return (
    <Sheet open={aberto} onClose={onClose} title="Novo encaixe">
      {aberto && <EncaixeForm key={`${data}-${horaInicial ?? ''}`} data={data} horaInicial={horaInicial} onClose={onClose} />}
    </Sheet>
  );
}

function EncaixeForm({ data, horaInicial, onClose }: { data: string; horaInicial?: string; onClose: () => void }) {
  const { executar, ocupado } = usePainel();
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [servicos, setServicos] = useState<ServicoBase[]>(['CABELO']);
  const [hora, setHora] = useState(horaInicial ?? '');
  const [erro, setErro] = useState<string | null>(null);

  const telefoneOk = whatsappValido(telefone);
  // Assinante, preço e horários livres: tudo calculado no servidor.
  const previaQ = useDadosAdmin<PreviaEncaixe>(`encaixe|${data}|${telefoneOk ? telefone : ''}|${servicos.join('+')}`, () =>
    previaEncaixeAction({ data, whatsapp: telefoneOk ? telefone : '', servicos }),
  );
  const previa = previaQ.estado === 'ok' ? previaQ.dados : null;
  const assinante = previa?.assinante ?? null;
  const cotacao = previa?.cotacao ?? null;
  const horarios = previa?.horarios ?? [];
  const horaValida = horarios.includes(hora);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    // Campo vazio + assinante reconhecido → usa o nome do assinante.
    const nomeFinal = (nome || assinante?.nome || '').trim();
    if (nomeFinal.length < 2) return setErro('Informe o nome do cliente.');
    if (!telefoneOk) return setErro('Informe um WhatsApp válido com DDD.');
    if (!servicos.length) return setErro('Escolha ao menos um serviço.');
    if (!horaValida) return setErro('Escolha um horário livre.');
    const ok = await executar(
      () => encaixarAction({ data, hora, nome: nomeFinal, whatsapp: telefone, servicos }),
      `Encaixe salvo: ${nomeFinal} às ${hora}`,
    );
    if (ok) onClose();
  }

  return (
    <form onSubmit={salvar} noValidate className="space-y-4 pb-2">
      <p className="text-sm text-neutral-400 first-letter:uppercase">
        {formatarData(data, { weekday: 'long', day: '2-digit', month: 'long' })}
      </p>
      <div>
        <label htmlFor="enc-whats" className={label}>
          WhatsApp
        </label>
        <input
          id="enc-whats"
          className={input}
          value={telefone}
          onChange={(e) => setTelefone(mascararTelefone(e.target.value))}
          inputMode="tel"
          placeholder="(33) 99999-9999"
        />
        {assinante && (
          <p className="mt-2 flex items-center gap-2 text-sm" style={{ color: assinante.cor }}>
            <Crown className="size-4" aria-hidden /> Assinante {assinante.planoNome} · {assinante.creditosRestantes} créditos
          </p>
        )}
      </div>
      <div>
        <label htmlFor="enc-nome" className={label}>
          Nome
        </label>
        <input
          id="enc-nome"
          className={input}
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          placeholder={assinante?.nome ?? 'Nome do cliente'}
          onFocus={() => !nome && assinante && setNome(assinante.nome)}
        />
      </div>
      <div>
        <p className={label}>Serviços</p>
        <SeletorServicos valor={servicos} onChange={setServicos} />
      </div>
      <div>
        <p className={label}>Horário</p>
        {previaQ.estado !== 'ok' ? (
          <EstadoCarregamento estado={previaQ} />
        ) : horarios.length === 0 ? (
          <Vazio>Nenhum horário livre para esses serviços nesta data.</Vazio>
        ) : (
          <div className="grid grid-cols-4 gap-2">
            {horarios.map((h) => (
              <button
                key={h}
                type="button"
                aria-pressed={h === hora}
                onClick={() => setHora(h)}
                className={`h-12 rounded-xl border font-mono text-sm font-semibold transition ${
                  h === hora ? 'border-cout-gold bg-cout-gold text-black' : 'border-white/10 bg-cout-black text-neutral-200'
                }`}
              >
                {h}
              </button>
            ))}
          </div>
        )}
        {hora && !horaValida && horarios.length > 0 && (
          <p className="mt-2 text-xs text-amber-400">
            {hora} não comporta esses serviços — escolha outro horário.
          </p>
        )}
      </div>

      {cotacao && (
        <div className="flex items-center justify-between rounded-2xl border border-cout-gold/30 bg-cout-gold/5 px-4 py-3">
          <span className="text-sm text-neutral-300">{cotacao.assinaturaId ? 'Pelo plano' : 'Valor avulso'}</span>
          <span className="text-xl font-bold text-cout-gold">{formatarBRL(cotacao.valorCentavos)}</span>
        </div>
      )}
      {telefoneOk && previa && !assinante && (
        <p className="text-xs text-neutral-500">{formatarWhatsapp(telefone)} não tem plano ativo — será cobrado avulso.</p>
      )}

      {erro && (
        <p role="alert" className="flex items-center gap-2 text-sm text-red-400">
          <Ban className="size-4" aria-hidden /> {erro}
        </p>
      )}
      <button type="submit" disabled={ocupado} aria-busy={ocupado} className={btnPrimary}>
        <Check className="size-5" aria-hidden /> {ocupado ? 'Salvando…' : 'Salvar encaixe'}
      </button>
    </form>
  );
}
