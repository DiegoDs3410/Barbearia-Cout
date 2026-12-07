'use client';

import { AlertTriangle, CalendarOff, CalendarPlus, Clock, Lock, Moon, Sun, Sunset, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Sheet } from '@/components/ui/Sheet';
import { btnPrimary, btnSecondary, card, input, label } from '@/components/ui/styles';
import {
  criarBloqueioAction,
  dadosHorariosAction,
  removerBloqueioAction,
  removerHorarioExtraAction,
  salvarHorarioExtraAction,
  type DadosHorarios,
} from '@/app/actions/admin';
import type { TurnoId } from '@/lib/config';
import { formatarData, hojeNaBarbearia } from '@/lib/datetime';
import type { ConflitosBloqueio } from '@/services/agenda';
import type { Bloqueio } from '@/types/models';
import {
  BotaoWhatsapp,
  btnAcao,
  EstadoCarregamento,
  SeletorData,
  TituloSecao,
  useDadosAdmin,
  usePainel,
  Vazio,
} from './ui';

type NovoBloqueio = Omit<Bloqueio, 'id' | 'criadoEm'>;

const ICONE_TURNO: Record<TurnoId, typeof Sun> = { MANHA: Sun, TARDE: Sunset, NOITE: Moon };

export function AbaHorarios() {
  const [data, setData] = useState(hojeNaBarbearia);
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const estado = useDadosAdmin(`horarios|${data}`, () => dadosHorariosAction(data));

  function trocarData(d: string) {
    setData(d);
    setSelecionados([]);
  }

  return (
    <div className="space-y-5">
      <SeletorData data={data} onChange={trocarData} />
      {estado.estado === 'ok' ? (
        <ConteudoHorarios
          data={data}
          dados={estado.dados}
          selecionados={selecionados}
          setSelecionados={setSelecionados}
        />
      ) : (
        <EstadoCarregamento estado={estado} />
      )}
    </div>
  );
}

function ConteudoHorarios({
  data,
  dados: { turnos, aberto, bloqueios, horarios, extras },
  selecionados,
  setSelecionados,
}: {
  data: string;
  dados: DadosHorarios;
  selecionados: string[];
  setSelecionados: React.Dispatch<React.SetStateAction<string[]>>;
}) {
  const { executar, avisar, atualizar, ocupado } = usePainel();
  const [motivo, setMotivo] = useState('');
  const [especificos, setEspecificos] = useState(false);
  const [tentando, setTentando] = useState(false);
  const [pendente, setPendente] = useState<{ dados: NovoBloqueio; conflitos: ConflitosBloqueio } | null>(null);
  const travado = ocupado || tentando;
  // Dia fechado pela grade mas com horário extra também pode ser bloqueado.
  const semHorarios = horarios.length === 0;
  const diaBloqueado = bloqueios.some((b) => b.tipo === 'DIA');
  const turnosBloqueados = new Set(bloqueios.filter((b) => b.tipo === 'TURNO').map((b) => b.turno));
  const horasBloqueadas = new Set(bloqueios.flatMap((b) => (b.tipo === 'HORARIO' ? (b.horarios ?? []) : [])));

  function descrever(d: NovoBloqueio): string {
    if (d.tipo === 'DIA') return 'Dia inteiro bloqueado';
    if (d.tipo === 'TURNO') return `${turnos.find((t) => t.id === d.turno)?.nome} bloqueada`;
    return `${d.horarios?.length} horário(s) bloqueado(s)`;
  }

  async function tentar(parcial: Omit<NovoBloqueio, 'data' | 'motivo'>) {
    if (travado) return;
    const dados: NovoBloqueio = { ...parcial, data, motivo: motivo.trim() || undefined };
    setTentando(true);
    try {
      const r = await criarBloqueioAction({ dados, confirmado: false });
      if (!r.ok) {
        avisar(r.erro, 'erro');
      } else if (r.dados.ok) {
        avisar(descrever(dados));
        setSelecionados([]);
        setEspecificos(false);
        atualizar();
      } else {
        setPendente({ dados, conflitos: r.dados.conflitos });
      }
    } catch {
      avisar('Sem conexão com o servidor. Tente de novo.', 'erro');
    } finally {
      setTentando(false);
    }
  }

  async function confirmarMesmoAssim() {
    if (!pendente) return;
    const ok = await executar(
      () => criarBloqueioAction({ dados: pendente.dados, confirmado: true }),
      `${descrever(pendente.dados)} (clientes mantidos na agenda)`,
    );
    if (ok) {
      setPendente(null);
      setSelecionados([]);
      setEspecificos(false);
    }
  }

  return (
    <>
      {!aberto && (
        <p className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-neutral-300">
          <CalendarOff className="size-5 shrink-0 text-neutral-400" aria-hidden />
          Pela grade padrão, a barbearia fica fechada neste dia da semana. Você pode abrir horários extras abaixo.
        </p>
      )}

      <HorariosExtras data={data} extras={extras} />

      <section className={`${card} p-4`}>
        <TituloSecao>Bloquear com um toque</TituloSecao>
        <div className="grid grid-cols-3 gap-2">
          {turnos.map((t) => {
            const Icone = ICONE_TURNO[t.id];
            const ja = diaBloqueado || turnosBloqueados.has(t.id);
            return (
              <button
                key={t.id}
                type="button"
                disabled={ja || semHorarios || travado}
                onClick={() => tentar({ tipo: 'TURNO', turno: t.id })}
                className="flex h-20 flex-col items-center justify-center gap-1 rounded-2xl border border-white/10 bg-cout-black text-neutral-100 transition hover:border-cout-gold/60 active:scale-[0.98] disabled:opacity-35"
              >
                <Icone className="size-5 text-cout-gold" aria-hidden />
                <span className="text-sm font-semibold">{t.nome}</span>
                <span className="text-[11px] text-neutral-400">
                  {ja ? 'bloqueado' : `${t.inicio}–${t.fim}`}
                </span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          disabled={diaBloqueado || semHorarios || travado}
          onClick={() => tentar({ tipo: 'DIA' })}
          className={`${btnAcao} mt-2 h-14 w-full border border-red-500/40 bg-red-500/10 text-base text-red-200 hover:bg-red-500/20`}
        >
          <Lock className="size-5" aria-hidden /> {diaBloqueado ? 'Dia inteiro já bloqueado' : 'Bloquear dia inteiro'}
        </button>
        <button
          type="button"
          disabled={semHorarios || diaBloqueado}
          aria-expanded={especificos}
          onClick={() => setEspecificos((v) => !v)}
          className={`${btnAcao} mt-2 h-14 w-full border border-white/10 text-base text-neutral-200 hover:bg-white/5`}
        >
          <Clock className="size-5 text-cout-gold" aria-hidden /> Horários específicos
        </button>

        {especificos && (
          <div className="mt-3">
            <p className="mb-2 text-xs text-neutral-400">Toque nos horários que deseja bloquear:</p>
            <div className="grid grid-cols-3 gap-2 min-[400px]:grid-cols-4">
              {horarios.map((h) => {
                const ja = horasBloqueadas.has(h);
                const sel = selecionados.includes(h);
                return (
                  <button
                    key={h}
                    type="button"
                    disabled={ja}
                    aria-pressed={sel}
                    onClick={() => setSelecionados((s) => (sel ? s.filter((x) => x !== h) : [...s, h].sort()))}
                    className={`h-12 rounded-xl border font-mono text-base font-semibold transition disabled:line-through disabled:opacity-35 ${
                      sel ? 'border-red-400 bg-red-500/20 text-red-200' : 'border-white/10 bg-cout-black text-neutral-200'
                    }`}
                  >
                    {h}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              disabled={selecionados.length === 0 || travado}
              onClick={() => tentar({ tipo: 'HORARIO', horarios: selecionados })}
              className={`${btnPrimary} mt-3`}
            >
              Bloquear {selecionados.length || ''} horário{selecionados.length === 1 ? '' : 's'}
            </button>
          </div>
        )}

        <div className="mt-4">
          <label htmlFor="blq-motivo" className={label}>
            Motivo (opcional, só você vê)
          </label>
          <input
            id="blq-motivo"
            className={input}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            autoComplete="off"
            placeholder="Ex.: consulta médica"
            maxLength={60}
          />
        </div>
      </section>

      <section>
        <TituloSecao>Bloqueios desta data</TituloSecao>
        {bloqueios.length === 0 ? (
          <Vazio>Nenhum bloqueio. Agenda segue a grade padrão.</Vazio>
        ) : (
          <ul className="space-y-2">
            {bloqueios.map((b) => (
              <li key={b.id} className={`${card} flex items-center gap-3 p-3`}>
                <Lock className="size-5 shrink-0 text-red-300" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-neutral-100">
                    {b.tipo === 'DIA'
                      ? 'Dia inteiro'
                      : b.tipo === 'TURNO'
                        ? (turnos.find((t) => t.id === b.turno)?.nome ?? 'Turno')
                        : (b.horarios ?? []).join(', ')}
                  </p>
                  {b.motivo && <p className="truncate text-xs text-neutral-400">{b.motivo}</p>}
                </div>
                <button
                  type="button"
                  disabled={ocupado}
                  onClick={() => {
                    if (confirm('Remover este bloqueio e reabrir os horários?')) executar(() => removerBloqueioAction(b.id), 'Bloqueio removido');
                  }}
                  className={`${btnAcao} border border-white/10 text-neutral-200 hover:bg-white/5`}
                >
                  <Trash2 className="size-4" aria-hidden /> Remover
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Sheet open={!!pendente} onClose={() => setPendente(null)} title="Há clientes neste período">
        {pendente && (
          <AlertaConflito
            data={data}
            conflitos={pendente.conflitos}
            onConfirmar={confirmarMesmoAssim}
            onVoltar={() => setPendente(null)}
            ocupado={ocupado}
          />
        )}
      </Sheet>
    </>
  );
}

/** Abre horários só nesta data (ex.: sábado 07:30 antes da abertura). */
function HorariosExtras({ data, extras }: { data: string; extras: DadosHorarios['extras'] }) {
  const { executar, ocupado } = usePainel();
  const [hora, setHora] = useState('');

  async function abrir(e: FormEvent) {
    e.preventDefault();
    if (!/^\d{2}:\d{2}$/.test(hora)) return;
    const ok = await executar(
      () => salvarHorarioExtraAction({ data, hora }),
      `Horário extra ${hora} aberto em ${formatarData(data, { day: '2-digit', month: '2-digit' })}`,
    );
    if (ok) setHora('');
  }

  return (
    <section className={`${card} p-4`}>
      <TituloSecao>Abrir horário extra</TituloSecao>
      <p className="-mt-1 mb-3 text-sm text-neutral-400">
        Libera um horário só nesta data, mesmo fora do expediente (ex.: 07:30 num sábado).
      </p>
      <form onSubmit={abrir} className="flex gap-2">
        <label htmlFor="extra-hora" className="sr-only">
          Horário extra
        </label>
        <input
          id="extra-hora"
          type="time"
          step={300}
          value={hora}
          onChange={(e) => setHora(e.target.value)}
          className={`${input} min-w-0 flex-1 appearance-none font-mono`}
        />
        <button
          type="submit"
          disabled={!hora || ocupado}
          className={`${btnAcao} h-14 shrink-0 bg-gradient-to-r from-cout-gold to-cout-amber px-4 text-base text-black`}
        >
          <CalendarPlus className="size-5" aria-hidden /> Abrir
        </button>
      </form>
      {extras.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {extras.map((x) => (
            <li key={x.id} className="flex items-center gap-1 rounded-xl border border-cout-gold/40 bg-cout-gold/10 py-1 pr-1 pl-3">
              <span className="font-mono font-semibold text-cout-gold">{x.hora}</span>
              <button
                type="button"
                disabled={ocupado}
                onClick={() => {
                  if (confirm(`Fechar o horário extra das ${x.hora}?`)) {
                    executar(() => removerHorarioExtraAction(x.id), `Horário extra ${x.hora} removido`);
                  }
                }}
                aria-label={`Remover horário extra ${x.hora}`}
                className="flex size-11 items-center justify-center rounded-lg text-neutral-300 hover:bg-white/10"
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function AlertaConflito({
  data,
  conflitos,
  onConfirmar,
  onVoltar,
  ocupado,
}: {
  data: string;
  conflitos: ConflitosBloqueio;
  onConfirmar: () => void;
  onVoltar: () => void;
  ocupado: boolean;
}) {
  const dia = formatarData(data, { weekday: 'long', day: '2-digit', month: '2-digit' });
  const msg = (nome: string, hora: string) =>
    `Olá ${nome.split(' ')[0]}! Aqui é da Barbearia. Tive um imprevisto e não vou conseguir atender ${dia} às ${hora}. Podemos remarcar para outro horário?`;

  const afetados = [
    ...conflitos.agendamentos.map((a) => ({ id: a.id, nome: a.nome, hora: a.hora, whatsapp: a.whatsapp, tipo: 'Agendado' })),
    ...conflitos.clientesFixos.map((f) => ({ id: f.id, nome: f.nome, hora: f.hora, whatsapp: f.whatsapp ?? '', tipo: 'Cliente fixo' })),
  ].sort((a, b) => a.hora.localeCompare(b.hora));

  return (
    <div className="space-y-4 pb-2">
      <p className="flex items-start gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
        <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden />
        <span>
          {afetados.length} cliente{afetados.length === 1 ? '' : 's'} com horário neste período. O bloqueio{' '}
          <strong>não cancela</strong> ninguém automaticamente — avise pelo WhatsApp e cancele/remarque na Agenda.
        </span>
      </p>
      <ul className="space-y-2">
        {afetados.map((a) => (
          <li key={a.id} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-cout-black p-3">
            <span className="w-12 font-mono text-sm font-semibold text-neutral-300">{a.hora}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-neutral-100">{a.nome}</p>
              <p className="text-xs text-neutral-400">{a.tipo}</p>
            </div>
            {a.whatsapp ? (
              <BotaoWhatsapp numero={a.whatsapp} mensagem={msg(a.nome, a.hora)} rotulo="Avisar" />
            ) : (
              <span className="text-xs text-neutral-500">sem WhatsApp</span>
            )}
          </li>
        ))}
      </ul>
      <button type="button" onClick={onConfirmar} disabled={ocupado} aria-busy={ocupado} className={btnPrimary}>
        Bloquear mesmo assim
      </button>
      <button type="button" onClick={onVoltar} className={btnSecondary}>
        Voltar sem bloquear
      </button>
    </div>
  );
}
