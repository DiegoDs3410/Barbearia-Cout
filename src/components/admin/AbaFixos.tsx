'use client';

import { CalendarX2, Plus, Trash2, Undo2, UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Sheet } from '@/components/ui/Sheet';
import { btnPrimary, btnSecondary, card, input, label } from '@/components/ui/styles';
import {
  dadosFixosAction,
  liberarFixoNaDataAction,
  removerClienteFixoAction,
  removerExcecaoFixoAction,
  salvarClienteFixoAction,
  type DadosFixos,
} from '@/app/actions/admin';
import { formatarData, proximaOcorrenciaFixo } from '@/lib/datetime';
import { formatarWhatsapp, mascararTelefone, normalizarWhatsapp, whatsappValido } from '@/lib/phone';
import { descreverServicos } from '@/lib/plans';
import type { ClienteFixo, ServicoBase } from '@/types/models';
import {
  BotaoWhatsapp,
  btnAcao,
  EstadoCarregamento,
  SeletorServicos,
  TituloSecao,
  useDadosAdmin,
  usePainel,
  Vazio,
} from './ui';

const DIAS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
const DIAS_CURTOS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export function AbaFixos() {
  const estado = useDadosAdmin('fixos', dadosFixosAction);
  return estado.estado === 'ok' ? (
    <ConteudoFixos dados={estado.dados} />
  ) : (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Clientes fixos</h1>
      <EstadoCarregamento estado={estado} />
    </div>
  );
}

function ConteudoFixos({ dados }: { dados: DadosFixos }) {
  const { executar, ocupado } = usePainel();
  const [novo, setNovo] = useState(false);

  const { hoje, excecoes, creditosPorFixo, horariosPorDia } = dados;
  const fixos = dados.fixos
    .filter((f) => f.ativo)
    .sort((a, b) => a.diaSemana - b.diaSemana || a.hora.localeCompare(b.hora));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Clientes fixos</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Horário garantido toda semana. Fica bloqueado na agenda pública sem mostrar o nome.
        </p>
      </div>

      <button type="button" onClick={() => setNovo(true)} className={btnPrimary}>
        <UserPlus className="size-5" aria-hidden /> Cadastrar cliente fixo
      </button>

      <section>
        <TituloSecao>Cadastrados ({fixos.length})</TituloSecao>
        {fixos.length === 0 ? (
          <Vazio>Nenhum cliente fixo ainda.</Vazio>
        ) : (
          <ul className="space-y-3">
            {fixos.map((f) => {
              const proxima = proximaOcorrenciaFixo(f, hoje);
              const liberacoes = excecoes.filter((e) => e.clienteFixoId === f.id).sort((a, b) => a.data.localeCompare(b.data));
              const proximaLiberada = liberacoes.some((e) => e.data === proxima);
              const creditos = creditosPorFixo[f.id];
              return (
                <li key={f.id} className={`${card} p-4`}>
                  <div className="flex items-start gap-3">
                    <div className="flex size-14 shrink-0 flex-col items-center justify-center rounded-xl bg-sky-400/10 text-sky-300">
                      <span className="text-[11px] font-semibold uppercase">{DIAS_CURTOS[f.diaSemana]}</span>
                      <span className="font-mono text-sm font-bold">{f.hora}</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-neutral-100">{f.nome}</p>
                      <p className="text-xs text-neutral-400">
                        Toda {DIAS[f.diaSemana].toLowerCase()} às {f.hora}
                        {f.servicos?.length ? ` · ${descreverServicos(f.servicos)}` : ''}
                      </p>
                      {f.whatsapp && <p className="text-xs text-neutral-500">{formatarWhatsapp(f.whatsapp)}</p>}
                      {creditos !== undefined && <p className="mt-0.5 text-xs text-cout-gold">Assinante · {creditos} créditos</p>}
                    </div>
                    {f.whatsapp && <BotaoWhatsapp numero={f.whatsapp} compacto rotulo={`WhatsApp de ${f.nome}`} />}
                  </div>

                  {liberacoes.length > 0 && (
                    <ul className="mt-3 space-y-1">
                      {liberacoes.map((e) => (
                        <li key={e.id} className="flex items-center justify-between gap-2 rounded-xl bg-amber-500/10 py-1 pr-1 pl-3 text-sm text-amber-200">
                          <span className="flex items-center gap-2">
                            <CalendarX2 className="size-4" aria-hidden /> Liberado em {formatarData(e.data, { day: '2-digit', month: '2-digit' })}
                          </span>
                          <button
                            type="button"
                            disabled={ocupado}
                            onClick={() => executar(() => removerExcecaoFixoAction(e.id), 'Horário do fixo restaurado')}
                            className="flex h-11 items-center gap-1 rounded-lg px-3 text-xs font-semibold hover:bg-white/5"
                          >
                            <Undo2 className="size-4" aria-hidden /> Desfazer
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
                    <button
                      type="button"
                      disabled={proximaLiberada || ocupado}
                      onClick={() =>
                        executar(
                          () => liberarFixoNaDataAction({ clienteFixoId: f.id, data: proxima }),
                          `Liberado ${formatarData(proxima, { day: '2-digit', month: '2-digit' })} — horário aberto na agenda`,
                        )
                      }
                      className={`${btnAcao} border border-cout-gold/50 text-cout-gold hover:bg-cout-gold/10`}
                    >
                      {proximaLiberada
                        ? `Liberado em ${formatarData(proxima, { day: '2-digit', month: '2-digit' })}`
                        : `Liberar apenas esta semana (${formatarData(proxima, { day: '2-digit', month: '2-digit' })})`}
                    </button>
                    <button
                      type="button"
                      disabled={ocupado}
                      onClick={() => {
                        if (confirm(`Remover ${f.nome} dos clientes fixos? O horário volta a ficar livre toda semana.`)) {
                          executar(() => removerClienteFixoAction(f.id), 'Cliente fixo removido');
                        }
                      }}
                      aria-label={`Remover ${f.nome}`}
                      className={`${btnAcao} w-12 border border-red-500/30 px-0 text-red-300 hover:bg-red-500/10`}
                    >
                      <Trash2 className="size-5" aria-hidden />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Sheet open={novo} onClose={() => setNovo(false)} title="Novo cliente fixo">
        {novo && <FormFixo onClose={() => setNovo(false)} existentes={fixos} horariosPorDia={horariosPorDia} />}
      </Sheet>
    </div>
  );
}

function FormFixo({
  onClose,
  existentes,
  horariosPorDia,
}: {
  onClose: () => void;
  existentes: ClienteFixo[];
  horariosPorDia: string[][];
}) {
  const { executar, ocupado } = usePainel();
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [dia, setDia] = useState(5);
  const [hora, setHora] = useState('');
  const [servicos, setServicos] = useState<ServicoBase[]>(['CABELO']);
  const [erro, setErro] = useState<string | null>(null);

  // Horários da grade daquele dia da semana (calculados no servidor).
  const horarios = horariosPorDia[dia] ?? [];
  const ocupados = new Set(existentes.filter((f) => f.diaSemana === dia).map((f) => f.hora));

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (nome.trim().length < 2) return setErro('Informe o nome.');
    if (telefone && !whatsappValido(telefone)) return setErro('WhatsApp inválido (ou deixe em branco).');
    if (!hora) return setErro('Escolha o horário.');
    if (ocupados.has(hora)) return setErro('Já existe um cliente fixo neste dia e horário.');
    // O servidor vincula a assinatura ativa do WhatsApp, se houver.
    const ok = await executar(
      () =>
        salvarClienteFixoAction({
          nome: nome.trim(),
          whatsapp: telefone ? normalizarWhatsapp(telefone) : '',
          diaSemana: dia,
          hora,
          servicos,
        }),
      `${nome.trim()} fixo toda ${DIAS[dia].toLowerCase()} às ${hora}`,
    );
    if (ok) onClose();
  }

  return (
    <form onSubmit={salvar} noValidate className="space-y-4 pb-2">
      <div>
        <label htmlFor="fx-nome" className={label}>
          Nome
        </label>
        <input id="fx-nome" className={input} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome do cliente" />
      </div>
      <div>
        <label htmlFor="fx-whats" className={label}>
          WhatsApp
        </label>
        <input
          id="fx-whats"
          className={input}
          value={telefone}
          onChange={(e) => setTelefone(mascararTelefone(e.target.value))}
          inputMode="tel"
          placeholder="(33) 99999-9999"
        />
      </div>
      <div>
        <p className={label}>Dia da semana</p>
        <div className="grid grid-cols-4 gap-2">
          {DIAS_CURTOS.map((d, i) => (
            <button
              key={d}
              type="button"
              aria-pressed={dia === i}
              aria-label={DIAS[i]}
              onClick={() => {
                setDia(i);
                setHora('');
              }}
              className={`h-12 rounded-xl border text-sm font-semibold transition ${
                dia === i ? 'border-cout-gold bg-cout-gold text-black' : 'border-white/10 bg-cout-black text-neutral-200'
              }`}
            >
              {d}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className={label}>Horário</p>
        {horarios.length === 0 ? (
          <Vazio>A barbearia fica fechada às {DIAS[dia].toLowerCase()}s.</Vazio>
        ) : (
          <div className="grid grid-cols-4 gap-2">
            {horarios.map((h) => (
              <button
                key={h}
                type="button"
                disabled={ocupados.has(h)}
                aria-pressed={hora === h}
                onClick={() => setHora(h)}
                className={`h-12 rounded-xl border font-mono text-sm font-semibold transition disabled:line-through disabled:opacity-35 ${
                  hora === h ? 'border-cout-gold bg-cout-gold text-black' : 'border-white/10 bg-cout-black text-neutral-200'
                }`}
              >
                {h}
              </button>
            ))}
          </div>
        )}
      </div>
      <div>
        <p className={label}>Serviço</p>
        <SeletorServicos valor={servicos} onChange={setServicos} />
      </div>
      {erro && (
        <p role="alert" className="text-sm text-red-400">
          {erro}
        </p>
      )}
      <button type="submit" disabled={ocupado} aria-busy={ocupado} className={btnPrimary}>
        <Plus className="size-5" aria-hidden /> {ocupado ? 'Salvando…' : 'Salvar cliente fixo'}
      </button>
      <button type="button" onClick={onClose} className={btnSecondary}>
        Cancelar
      </button>
    </form>
  );
}
