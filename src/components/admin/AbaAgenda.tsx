'use client';

import {
  Ban,
  BadgeCheck,
  Check,
  Clock,
  CornerDownRight,
  Crown,
  Lock,
  Pencil,
  Plus,
  Repeat,
  Sparkles,
  Trash2,
  UserX,
  X,
} from 'lucide-react';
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
  confirmarPagamentoAction,
  editarAgendamentoAction,
  encaixarAction,
  excluirAgendamentoAction,
  liberarFixoNaDataAction,
  marcarFaltaAction,
  previaEncaixeAction,
  recusarPagamentoAction,
  type DadosAgendaDia,
  type PreviaEncaixe,
} from '@/app/actions/admin';
import type { Turno } from '@/lib/config';
import { descreverServicos } from '@/lib/plans';
import type { ItemLinhaTempo } from '@/services/agenda';
import type { Agendamento, Bloqueio, ServicoAvulso, ServicoBase, StatusAgendamento } from '@/types/models';
import {
  BotaoWhatsapp,
  btnAcao,
  CampoPreco,
  centavosParaTexto,
  EstadoCarregamento,
  type EstadoDados,
  Etiqueta,
  paraCentavos,
  SeletorData,
  SeletorServicos,
  TituloSecao,
  useDadosAdmin,
  usePainel,
  Vazio,
} from './ui';

type InfoDia = Pick<DadosAgendaDia, 'assinaturas' | 'planos' | 'turnos' | 'catalogo'>;

export function AbaAgenda() {
  const [data, setData] = useState(hojeNaBarbearia);
  const [encaixe, setEncaixe] = useState<{ hora?: string } | null>(null);
  const [editando, setEditando] = useState<Agendamento | null>(null);
  const estado = useDadosAdmin(`agenda|${data}`, () => agendaDoDiaAction(data));
  const catalogo = estado.estado === 'ok' ? estado.dados.catalogo : [];

  return (
    <div className="space-y-5">
      {estado.estado === 'ok' && estado.dados.aguardandoPix.length > 0 && (
        <AguardandoPagamento lista={estado.dados.aguardandoPix} info={estado.dados} onEditar={setEditando} />
      )}
      <SeletorData data={data} onChange={setData} />
      {estado.estado === 'ok' ? (
        <ConteudoDia
          data={data}
          dados={estado.dados}
          onEncaixar={(hora) => setEncaixe({ hora })}
          onNovo={() => setEncaixe({})}
          onEditar={setEditando}
        />
      ) : (
        <EstadoCarregamento estado={estado} />
      )}
      <Sheet open={!!encaixe} onClose={() => setEncaixe(null)} title="Novo encaixe">
        {encaixe && (
          <EncaixeForm
            key={`${data}-${encaixe.hora ?? ''}`}
            data={data}
            horaInicial={encaixe.hora}
            catalogo={catalogo}
            onClose={() => setEncaixe(null)}
          />
        )}
      </Sheet>
      <Sheet open={!!editando} onClose={() => setEditando(null)} title="Editar agendamento">
        {editando && (
          <EditarForm key={editando.id} ag={editando} catalogo={catalogo} onClose={() => setEditando(null)} />
        )}
      </Sheet>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Aguardando pagamento (Pix)                                          */
/* ------------------------------------------------------------------ */

function minutosAte(iso?: string): number | null {
  if (!iso) return null;
  return Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 60_000));
}

function AguardandoPagamento({
  lista,
  info,
  onEditar,
}: {
  lista: Agendamento[];
  info: InfoDia;
  onEditar: (a: Agendamento) => void;
}) {
  return (
    <section aria-labelledby="pix-pendentes" className="rounded-2xl border border-amber-500/40 bg-amber-500/5 p-3">
      <h2 id="pix-pendentes" className="mb-3 flex items-center gap-2 px-1 text-lg font-bold text-amber-200">
        <Clock className="size-5" aria-hidden /> Aguardando confirmação ({lista.length})
      </h2>
      <ul className="space-y-3">
        {lista.map((a) => (
          <li key={a.id}>
            <CartaoPagamento ag={a} info={info} onEditar={() => onEditar(a)} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function CartaoPagamento({ ag, info, onEditar }: { ag: Agendamento; info: InfoDia; onEditar: () => void }) {
  const { executar, ocupado } = usePainel();
  const restam = minutosAte(ag.expiraEm);
  const dinheiro = ag.formaPagamento === 'DINHEIRO';
  const primeiro = ag.nome.split(' ')[0];
  const quando = formatarData(ag.data, { weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.', '');

  return (
    <article className={`${card} p-3`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold text-neutral-100">{ag.nome}</p>
          <p className="text-sm text-neutral-300">
            <span className="first-letter:uppercase">{quando}</span> às <strong className="font-mono">{ag.hora}</strong>
          </p>
          <p className="text-xs break-words text-neutral-400">{descreverServicos(ag.servicos, info.catalogo)}</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span className="text-lg font-bold text-cout-gold">{formatarBRL(ag.valorCentavos)}</span>
            <Etiqueta className={dinheiro ? 'bg-emerald-500/15 text-emerald-300' : 'bg-sky-500/15 text-sky-300'}>
              {dinheiro ? 'Dinheiro na barbearia' : 'Pix'}
            </Etiqueta>
            {!dinheiro && (
              <Etiqueta className="bg-amber-500/15 text-amber-300">
                <Clock className="size-3" aria-hidden />
                {restam === null ? 'sem prazo' : restam > 0 ? `reservado por ${restam} min` : 'prazo vencendo'}
              </Etiqueta>
            )}
          </div>
        </div>
        <BotaoWhatsapp
          numero={ag.whatsapp}
          compacto
          rotulo={`WhatsApp de ${ag.nome}`}
          mensagem={
            dinheiro
              ? `Olá ${primeiro}! Seu horário (${quando} às ${ag.hora}) está confirmado. O pagamento de ${formatarBRL(ag.valorCentavos)} é na barbearia.`
              : `Olá ${primeiro}! Recebemos seu pedido de horário (${quando} às ${ag.hora}). Assim que o Pix de ${formatarBRL(ag.valorCentavos)} for confirmado, seu horário fica garantido.`
          }
        />
      </div>
      <button
        type="button"
        disabled={ocupado}
        onClick={() =>
          executar(
            () => confirmarPagamentoAction(ag.id),
            dinheiro ? `Agendamento confirmado — ${primeiro} às ${ag.hora}` : `Pagamento confirmado — ${primeiro} às ${ag.hora}`,
          )
        }
        className={`${btnPrimary} mt-3`}
      >
        <BadgeCheck className="size-5" aria-hidden /> {dinheiro ? 'Confirmar agendamento' : 'Confirmar Pagamento'}
      </button>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={ocupado}
          onClick={() => {
            if (confirm(`Recusar o agendamento de ${ag.nome} (${quando} às ${ag.hora})? O horário volta a ficar livre.`)) {
              executar(() => recusarPagamentoAction(ag.id), 'Agendamento recusado — horário liberado');
            }
          }}
          className={`${btnAcao} border border-red-500/40 text-red-300 hover:bg-red-500/10`}
        >
          <X className="size-5" aria-hidden /> Recusar
        </button>
        <button type="button" onClick={onEditar} className={`${btnAcao} border border-white/10 text-neutral-200 hover:bg-white/5`}>
          <Pencil className="size-4" aria-hidden /> Editar
        </button>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Dia selecionado                                                     */
/* ------------------------------------------------------------------ */

function ConteudoDia({
  data,
  dados,
  onEncaixar,
  onNovo,
  onEditar,
}: {
  data: string;
  dados: DadosAgendaDia;
  onEncaixar: (hora: string) => void;
  onNovo: () => void;
  onEditar: (a: Agendamento) => void;
}) {
  const { linha, doDia } = dados;
  const naLinha = new Set(linha.map((i) => i.agendamento?.id).filter(Boolean));
  const foraDaGrade = doDia.filter(
    (a) => (a.status === 'AGENDADO' || a.status === 'CONCLUIDO' || a.status === 'PENDENTE_PAGAMENTO') && !naLinha.has(a.id),
  );
  const encerrados = doDia.filter((a) => a.status === 'CANCELADO' || a.status === 'FALTOU' || a.status === 'EXPIRADO');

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
          <Vazio>Barbearia fechada neste dia (pela grade padrão). Abra um horário extra na aba Horários.</Vazio>
        ) : (
          <ol className="space-y-2">
            {linha.map((item) => (
              <li key={item.hora}>
                <LinhaItem item={item} data={data} info={dados} onEncaixar={onEncaixar} onEditar={onEditar} />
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
              <CartaoAtendimento key={a.id} ag={a} info={dados} onEditar={() => onEditar(a)} />
            ))}
          </div>
        </section>
      )}

      {encerrados.length > 0 && (
        <section>
          <TituloSecao>Cancelados, faltas e Pix não pagos</TituloSecao>
          <ul className="space-y-2">
            {encerrados.map((a) => (
              <li key={a.id} className={`${card} flex items-center gap-2 p-3`}>
                <span className="w-12 shrink-0 font-mono text-sm text-neutral-400">{a.hora}</span>
                <div className="min-w-0 flex-1 opacity-80">
                  <p className="truncate text-sm font-medium text-neutral-300 line-through">{a.nome}</p>
                  <p className="text-xs text-neutral-500">{ROTULO_STATUS[a.status]}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onEditar(a)}
                  aria-label={`Editar agendamento de ${a.nome}`}
                  className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-white/10 text-neutral-300 hover:bg-white/5"
                >
                  <Pencil className="size-5" aria-hidden />
                </button>
                <BotaoWhatsapp numero={a.whatsapp} compacto rotulo={`WhatsApp de ${a.nome}`} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

const ROTULO_STATUS: Record<StatusAgendamento, string> = {
  PENDENTE_PAGAMENTO: 'Aguardando Pix',
  EXPIRADO: 'Pix não confirmado no prazo',
  AGENDADO: 'Agendado',
  CONCLUIDO: 'Concluído',
  CANCELADO: 'Cancelado',
  FALTOU: 'Faltou',
};

function Resumo({ valor, rotulo }: { valor: string; rotulo: string }) {
  return (
    <div className={`${card} min-w-0 px-2 py-3`}>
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
  onEditar,
}: {
  item: ItemLinhaTempo;
  data: string;
  info: InfoDia;
  onEncaixar: (hora: string) => void;
  onEditar: (a: Agendamento) => void;
}) {
  const { executar, ocupado } = usePainel();
  const hora = (
    <span className="flex w-12 shrink-0 flex-col pt-3 font-mono text-sm font-semibold text-neutral-300">
      {item.hora}
      {item.extra && <span className="font-sans text-[10px] font-medium text-cout-gold">extra</span>}
    </span>
  );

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
          <p className="flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-xl bg-white/[0.03] px-4 text-xs text-neutral-500">
            <CornerDownRight className="size-4 shrink-0" aria-hidden />
            <span className="truncate">continuação — {item.agendamento?.nome}</span>
          </p>
        </div>
      );

    case 'BLOQUEADO':
      return (
        <div className="flex gap-3">
          {hora}
          <p className="flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-2xl border border-red-500/20 bg-red-500/5 px-4 text-sm text-red-300">
            <Lock className="size-4 shrink-0" aria-hidden />
            <span className="min-w-0 break-words">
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
          <div className="min-w-0 flex-1 rounded-2xl border border-sky-400/25 bg-sky-400/5 p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-semibold text-neutral-100">{f?.nome}</p>
                <Etiqueta className="mt-1 bg-sky-400/15 text-sky-300">
                  <Repeat className="size-3" aria-hidden /> Cliente fixo
                </Etiqueta>
                {f?.servicos?.length ? (
                  <p className="mt-1 text-xs text-neutral-400">{descreverServicos(f.servicos, info.catalogo)}</p>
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
          <div className="min-w-0 flex-1">
            {item.agendamento && (
              <CartaoAtendimento ag={item.agendamento} info={info} onEditar={() => onEditar(item.agendamento!)} />
            )}
          </div>
        </div>
      );
  }
}

function CartaoAtendimento({ ag, info, onEditar }: { ag: Agendamento; info: InfoDia; onEditar: () => void }) {
  const { executar, ocupado } = usePainel();
  const assinatura = ag.assinaturaId ? info.assinaturas[ag.assinaturaId] : undefined;
  const plano = assinatura ? info.planos.find((p) => p.id === assinatura.planoId) : undefined;
  const concluido = ag.status === 'CONCLUIDO';
  const aguardando = ag.status === 'PENDENTE_PAGAMENTO';

  const mensagem = `Olá ${ag.nome.split(' ')[0]}! Passando para lembrar do seu horário na barbearia ${
    formatarData(ag.data, { weekday: 'long', day: '2-digit', month: '2-digit' })
  } às ${ag.hora}.`;

  return (
    <article
      className={`rounded-2xl border p-3 ${
        concluido
          ? 'border-emerald-500/25 bg-emerald-500/5'
          : aguardando
            ? 'border-amber-500/40 bg-amber-500/5'
            : 'border-white/10 bg-cout-graphite'
      }`}
      style={!concluido && !aguardando && plano ? { borderColor: `${plano.cor}55` } : undefined}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold text-neutral-100">{ag.nome}</p>
          <p className="text-xs break-words text-neutral-400">
            {descreverServicos(ag.servicos, info.catalogo)} · {ag.duracaoMin} min
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {aguardando ? (
              <Etiqueta className="bg-amber-500/15 text-amber-300">
                <Clock className="size-3" aria-hidden /> Aguardando Pix
              </Etiqueta>
            ) : plano ? (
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
            {ag.pagamentoConfirmadoEm && (
              <Etiqueta className="bg-emerald-500/15 text-emerald-400">
                <Check className="size-3" aria-hidden /> Pix pago
              </Etiqueta>
            )}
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
        <div className="flex shrink-0 flex-col gap-2">
          <BotaoWhatsapp numero={ag.whatsapp} mensagem={mensagem} compacto rotulo={`WhatsApp de ${ag.nome}`} />
          <button
            type="button"
            onClick={onEditar}
            aria-label={`Editar agendamento de ${ag.nome}`}
            className="flex size-12 items-center justify-center rounded-xl border border-white/10 text-neutral-300 hover:bg-white/5"
          >
            <Pencil className="size-5" aria-hidden />
          </button>
        </div>
      </div>

      {aguardando && (
        <button
          type="button"
          disabled={ocupado}
          onClick={() => executar(() => confirmarPagamentoAction(ag.id), 'Pagamento confirmado — horário garantido')}
          className={`${btnAcao} mt-3 w-full bg-gradient-to-r from-cout-gold to-cout-amber text-black`}
        >
          <BadgeCheck className="size-5" aria-hidden /> Confirmar Pagamento
        </button>
      )}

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
            aria-label="Cancelar agendamento"
            className={`${btnAcao} border border-red-500/30 text-red-300 hover:bg-red-500/10`}
          >
            <X className="size-5" aria-hidden />
            <span className="hidden min-[400px]:inline">Cancelar</span>
          </button>
        </div>
      )}
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Seletor de horários (encaixe e edição)                              */
/* ------------------------------------------------------------------ */

function GradeHorarios({
  previaQ,
  horarios,
  hora,
  onHora,
}: {
  previaQ: EstadoDados<PreviaEncaixe>;
  horarios: string[];
  hora: string;
  onHora: (h: string) => void;
}) {
  if (previaQ.estado !== 'ok') return <EstadoCarregamento estado={previaQ} />;
  if (horarios.length === 0) return <Vazio>Nenhum horário livre para esses serviços nesta data.</Vazio>;
  return (
    <div className="grid grid-cols-3 gap-2 min-[400px]:grid-cols-4">
      {horarios.map((h) => (
        <button
          key={h}
          type="button"
          aria-pressed={h === hora}
          onClick={() => onHora(h)}
          className={`h-12 rounded-xl border font-mono text-base font-semibold transition ${
            h === hora ? 'border-cout-gold bg-cout-gold text-black' : 'border-white/10 bg-cout-black text-neutral-200'
          }`}
        >
          {h}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* + Novo Encaixe                                                      */
/* ------------------------------------------------------------------ */

function servicoPadrao(catalogo: ServicoAvulso[]): ServicoBase[] {
  const primeiro = catalogo.find((s) => s.ativo && s.componentes.length === 1);
  return primeiro ? [primeiro.componentes[0]] : [];
}

function EncaixeForm({
  data,
  horaInicial,
  catalogo,
  onClose,
}: {
  data: string;
  horaInicial?: string;
  catalogo: ServicoAvulso[];
  onClose: () => void;
}) {
  const { executar, ocupado } = usePainel();
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [servicos, setServicos] = useState<ServicoBase[]>(() => servicoPadrao(catalogo));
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
          autoComplete="off"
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
          autoComplete="off"
          placeholder={assinante?.nome ?? 'Nome do cliente'}
          onFocus={() => !nome && assinante && setNome(assinante.nome)}
        />
      </div>
      <div>
        <p className={label}>Serviços</p>
        <SeletorServicos valor={servicos} onChange={setServicos} catalogo={catalogo} />
      </div>
      <div>
        <p className={label}>Horário</p>
        <GradeHorarios previaQ={previaQ} horarios={horarios} hora={hora} onHora={setHora} />
        {hora && !horaValida && horarios.length > 0 && (
          <p className="mt-2 text-xs text-amber-400">{hora} não comporta esses serviços — escolha outro horário.</p>
        )}
      </div>

      {cotacao && (
        <div className="flex items-center justify-between rounded-2xl border border-cout-gold/30 bg-cout-gold/5 px-4 py-3">
          <span className="text-sm text-neutral-300">
            {cotacao.assinaturaId ? 'Pelo plano' : cotacao.motivoSemPlano === 'LIMITE_SEMANAL' ? 'Avulso (plano já usado na semana)' : 'Valor avulso'}
          </span>
          <span className="text-xl font-bold text-cout-gold">{formatarBRL(cotacao.valorCentavos)}</span>
        </div>
      )}
      {telefoneOk && previa && !assinante && (
        <p className="text-xs text-neutral-500">{formatarWhatsapp(telefone)} não tem plano ativo — será cobrado avulso.</p>
      )}

      {erro && (
        <p role="alert" className="flex items-center gap-2 text-sm text-red-400">
          <Ban className="size-4 shrink-0" aria-hidden /> {erro}
        </p>
      )}
      <div className="sticky bottom-0 -mx-5 bg-cout-graphite px-5 pt-2 pb-1">
        <button type="submit" disabled={ocupado} aria-busy={ocupado} className={btnPrimary}>
          <Check className="size-5" aria-hidden /> {ocupado ? 'Salvando…' : 'Salvar encaixe'}
        </button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Editar / excluir                                                    */
/* ------------------------------------------------------------------ */

const STATUS_EDITAVEIS: { id: StatusAgendamento; nome: string }[] = [
  { id: 'AGENDADO', nome: 'Agendado' },
  { id: 'PENDENTE_PAGAMENTO', nome: 'Aguard. Pix' },
  { id: 'CONCLUIDO', nome: 'Concluído' },
  { id: 'CANCELADO', nome: 'Cancelado' },
  { id: 'FALTOU', nome: 'Faltou' },
  { id: 'EXPIRADO', nome: 'Pix expirou' },
];

function EditarForm({ ag, catalogo, onClose }: { ag: Agendamento; catalogo: ServicoAvulso[]; onClose: () => void }) {
  const { executar, ocupado } = usePainel();
  const [data, setData] = useState(ag.data);
  const [hora, setHora] = useState(ag.hora);
  const [nome, setNome] = useState(ag.nome);
  const [telefone, setTelefone] = useState(() => mascararTelefone(ag.whatsapp));
  const [servicos, setServicos] = useState<ServicoBase[]>(ag.servicos);
  const [status, setStatus] = useState<StatusAgendamento>(ag.status);
  const [valor, setValor] = useState(() => centavosParaTexto(ag.valorCentavos));
  const [valorManual, setValorManual] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const telefoneOk = whatsappValido(telefone);
  const previaQ = useDadosAdmin<PreviaEncaixe>(
    `editar|${ag.id}|${data}|${telefoneOk ? telefone : ''}|${servicos.join('+')}`,
    () => previaEncaixeAction({ data, whatsapp: telefoneOk ? telefone : '', servicos, ignorarId: ag.id }),
  );
  const previa = previaQ.estado === 'ok' ? previaQ.dados : null;
  const horarios = previa?.horarios ?? [];
  // O horário atual continua aparecendo mesmo se ficou fora da grade (ex.: grade mudou).
  const listaHorarios = data === ag.data && !horarios.includes(ag.hora) ? [ag.hora, ...horarios].sort() : horarios;
  const cotacao = previa?.cotacao ?? null;

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (nome.trim().length < 2) return setErro('Informe o nome.');
    if (!telefoneOk) return setErro('Informe um WhatsApp válido com DDD.');
    if (!servicos.length) return setErro('Escolha ao menos um serviço.');
    if (!hora) return setErro('Escolha o horário.');
    let valorCentavos: number | undefined;
    if (valorManual) {
      const c = paraCentavos(valor);
      if (c === null) return setErro('Valor inválido.');
      valorCentavos = c;
    }
    const ok = await executar(
      () =>
        editarAgendamentoAction({
          id: ag.id,
          data,
          hora,
          nome: nome.trim(),
          whatsapp: telefone,
          servicos,
          status,
          valorCentavos,
        }),
      'Agendamento atualizado',
    );
    if (ok) onClose();
  }

  async function excluir() {
    const aviso = ag.creditoConsumido
      ? `Excluir de vez o agendamento de ${ag.nome}? O crédito usado volta para o plano. Não dá para desfazer.`
      : `Excluir de vez o agendamento de ${ag.nome}? Não dá para desfazer.`;
    if (!confirm(aviso)) return;
    const ok = await executar(() => excluirAgendamentoAction(ag.id), 'Agendamento excluído');
    if (ok) onClose();
  }

  return (
    <form onSubmit={salvar} noValidate className="space-y-4 pb-2">
      <div>
        <p className={label}>Status</p>
        <div className="grid grid-cols-3 gap-2">
          {STATUS_EDITAVEIS.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={status === s.id}
              onClick={() => setStatus(s.id)}
              className={`min-h-12 rounded-xl border px-1 text-sm leading-tight font-semibold transition ${
                status === s.id ? 'border-cout-gold bg-cout-gold text-black' : 'border-white/10 bg-cout-black text-neutral-300'
              }`}
            >
              {s.nome}
            </button>
          ))}
        </div>
        {status === 'CONCLUIDO' && ag.status !== 'CONCLUIDO' && ag.assinaturaId && (
          <p className="mt-2 text-xs text-amber-300">Ao salvar como concluído, 1 crédito do plano é descontado.</p>
        )}
        {ag.status === 'CONCLUIDO' && status !== 'CONCLUIDO' && ag.creditoConsumido && (
          <p className="mt-2 text-xs text-amber-300">O crédito usado volta para o plano do cliente.</p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 min-[400px]:grid-cols-2">
        <div>
          <label htmlFor="ed-nome" className={label}>
            Nome
          </label>
          <input id="ed-nome" className={input} value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="off" />
        </div>
        <div>
          <label htmlFor="ed-whats" className={label}>
            WhatsApp
          </label>
          <input
            id="ed-whats"
            className={input}
            value={telefone}
            onChange={(e) => setTelefone(mascararTelefone(e.target.value))}
            inputMode="tel"
            autoComplete="off"
          />
        </div>
      </div>

      <div>
        <p className={label}>Serviços</p>
        <SeletorServicos valor={servicos} onChange={setServicos} catalogo={catalogo} />
      </div>

      <div>
        <label htmlFor="ed-data" className={label}>
          Data
        </label>
        <input
          id="ed-data"
          type="date"
          className={`${input} appearance-none`}
          value={data}
          onChange={(e) => e.target.value && setData(e.target.value)}
        />
      </div>
      <div>
        <p className={label}>Horário</p>
        <GradeHorarios previaQ={previaQ} horarios={listaHorarios} hora={hora} onHora={setHora} />
      </div>

      <div className="space-y-2 rounded-2xl border border-white/10 p-3">
        {cotacao && !valorManual && (
          <p className="flex items-center justify-between gap-2 text-sm text-neutral-300">
            <span className="flex items-center gap-1">
              <Sparkles className="size-4 text-cout-gold" aria-hidden /> Valor calculado
            </span>
            <strong className="text-cout-gold">{formatarBRL(cotacao.valorCentavos)}</strong>
          </p>
        )}
        <label className="flex min-h-11 items-center gap-3 text-sm text-neutral-200">
          <input
            type="checkbox"
            checked={valorManual}
            onChange={(e) => setValorManual(e.target.checked)}
            className="size-5 accent-[#D4AF37]"
          />
          Definir o valor manualmente
        </label>
        {valorManual && <CampoPreco id="ed-valor" rotulo="Valor do atendimento" valor={valor} onChange={setValor} />}
        {!valorManual && (
          <p className="text-xs text-neutral-500">
            Atual: {formatarBRL(ag.valorCentavos)}. Recalculado automaticamente se mudar serviços, data ou cliente.
          </p>
        )}
      </div>

      {erro && (
        <p role="alert" className="flex items-center gap-2 text-sm text-red-400">
          <Ban className="size-4 shrink-0" aria-hidden /> {erro}
        </p>
      )}
      <div className="sticky bottom-0 -mx-5 bg-cout-graphite px-5 pt-2 pb-1">
        <button type="submit" disabled={ocupado} aria-busy={ocupado} className={btnPrimary}>
          <Check className="size-5" aria-hidden /> {ocupado ? 'Salvando…' : 'Salvar alterações'}
        </button>
      </div>
      <div className="pt-2">
        <button
          type="button"
          disabled={ocupado}
          onClick={excluir}
          className={`${btnAcao} h-12 w-full border border-red-500/40 text-red-300 hover:bg-red-500/10`}
        >
          <Trash2 className="size-5" aria-hidden /> Excluir agendamento
        </button>
      </div>
    </form>
  );
}
