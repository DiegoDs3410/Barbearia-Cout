'use client';

import { Clock, Pencil, Plus, Save, Scissors, Store } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  dadosAjustesAction,
  salvarGeralAction,
  salvarGradeAction,
  salvarServicoAction,
  type DadosAjustes,
} from '@/app/actions/admin';
import { Sheet } from '@/components/ui/Sheet';
import { btnPrimary, btnSecondary, card, input, label } from '@/components/ui/styles';
import { BARBEARIA, type Turno } from '@/lib/config';
import { formatarBRL } from '@/lib/money';
import { formatarWhatsapp, mascararTelefone, normalizarWhatsapp } from '@/lib/phone';
import { descreverServicos } from '@/lib/plans';
import type { GradeDia, GradeSemanal, ServicoAvulso, ServicoBase } from '@/types/models';
import {
  CampoPreco,
  centavosParaTexto,
  EstadoCarregamento,
  Interruptor,
  paraCentavos,
  SeletorServicos,
  TituloSecao,
  useDadosAdmin,
  usePainel,
} from './ui';

const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export function AbaAjustes() {
  const estado = useDadosAdmin('ajustes', dadosAjustesAction);
  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold">Ajustes</h1>
      {estado.estado === 'ok' ? (
        <>
          {/* key: recarrega os formulários com os valores salvos após cada gravação */}
          <Geral key={`g-${estado.dados.config.pixChave}-${estado.dados.nomeBarbearia}`} dados={estado.dados} />
          <Grade dados={estado.dados} />
          <Servicos servicos={estado.dados.servicos} />
        </>
      ) : (
        <EstadoCarregamento estado={estado} />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Geral                                                               */
/* ------------------------------------------------------------------ */

function Geral({ dados }: { dados: DadosAjustes }) {
  const { executar, ocupado } = usePainel();
  const [nome, setNome] = useState(dados.nomeBarbearia);
  const [whats, setWhats] = useState(() => formatarWhatsapp(dados.whatsappOficial));
  const [pix, setPix] = useState(dados.pixChave);
  const [reserva, setReserva] = useState(String(dados.config.reservaPagamentoMin));
  const [antecedencia, setAntecedencia] = useState(String(dados.config.antecedenciaMinimaMin));
  const [erro, setErro] = useState<string | null>(null);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (nome.trim().length < 2) return setErro('Informe o nome da barbearia.');
    // Chave Pix: CPF/CNPJ/telefone digitados com pontuação viram só dígitos.
    let chave = pix.trim();
    if (/^[\d.\-/()\s+]+$/.test(chave)) chave = chave.replace(/\D/g, '');
    if (!chave || chave.length > 77) return setErro('Informe uma chave Pix válida.');
    const numero = normalizarWhatsapp(whats);
    if (!/^55\d{10,11}$/.test(numero)) return setErro('WhatsApp inválido (DDD + número).');
    const reservaMin = Number(reserva);
    if (!Number.isInteger(reservaMin) || reservaMin < 5 || reservaMin > 1440) return setErro('Prazo do Pix: de 5 a 1440 minutos.');
    const antecedenciaMin = Number(antecedencia);
    if (!Number.isInteger(antecedenciaMin) || antecedenciaMin < 0) return setErro('Antecedência mínima inválida.');

    await executar(
      () =>
        salvarGeralAction({
          nomeBarbearia: nome.trim(),
          pixChave: chave,
          whatsappOficial: numero,
          reservaPagamentoMin: reservaMin,
          antecedenciaMinimaMin: antecedenciaMin,
        }),
      'Dados da barbearia salvos',
    );
  }

  return (
    <section>
      <TituloSecao>
        <span className="flex items-center gap-2">
          <Store className="size-5 text-cout-gold" aria-hidden /> Barbearia
        </span>
      </TituloSecao>
      <form onSubmit={salvar} noValidate className={`${card} space-y-4 p-4`}>
        <div>
          <label htmlFor="aj-nome" className={label}>
            Nome da barbearia
          </label>
          <input id="aj-nome" className={input} value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} autoComplete="off" />
        </div>
        <div>
          <label htmlFor="aj-whats" className={label}>
            WhatsApp (recebe comprovantes)
          </label>
          <input
            id="aj-whats"
            className={input}
            value={whats}
            onChange={(e) => setWhats(mascararTelefone(e.target.value))}
            inputMode="tel"
            autoComplete="off"
            placeholder="(33) 99910-1252"
          />
          <p className="mt-1.5 text-xs text-neutral-500">
            Se o link do WhatsApp não abrir a conversa certa, teste com/sem o 9 depois do DDD.
          </p>
        </div>
        <div>
          <label htmlFor="aj-pix" className={label}>
            Chave Pix
          </label>
          <input id="aj-pix" className={input} value={pix} onChange={(e) => setPix(e.target.value)} autoComplete="off" />
          <p className="mt-1.5 text-xs text-neutral-500">
            Padrão: CPF {BARBEARIA.pixChavePadrao}. Cidade no Pix: {BARBEARIA.pixCidade}.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="aj-reserva" className={label}>
              Prazo do Pix (min)
            </label>
            <input
              id="aj-reserva"
              className={input}
              inputMode="numeric"
              value={reserva}
              onChange={(e) => setReserva(e.target.value.replace(/\D/g, '').slice(0, 4))}
            />
          </div>
          <div>
            <label htmlFor="aj-antec" className={label}>
              Antecedência (min)
            </label>
            <input
              id="aj-antec"
              className={input}
              inputMode="numeric"
              value={antecedencia}
              onChange={(e) => setAntecedencia(e.target.value.replace(/\D/g, '').slice(0, 5))}
            />
          </div>
        </div>
        <p className="-mt-2 text-xs text-neutral-500">
          Prazo do Pix: quanto tempo o horário avulso fica reservado esperando o pagamento. Antecedência: tempo mínimo
          entre agora e o horário marcado pelo cliente.
        </p>
        {erro && (
          <p role="alert" className="text-sm text-red-400">
            {erro}
          </p>
        )}
        <button type="submit" disabled={ocupado} aria-busy={ocupado} className={btnPrimary}>
          <Save className="size-5" aria-hidden /> {ocupado ? 'Salvando…' : 'Salvar dados'}
        </button>
      </form>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Grade semanal                                                       */
/* ------------------------------------------------------------------ */

function CampoHora({ id, rotulo, valor, onChange }: { id: string; rotulo: string; valor: string; onChange: (v: string) => void }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-xs text-neutral-400">
        {rotulo}
      </label>
      <input
        id={id}
        type="time"
        step={300}
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        className="h-12 w-full min-w-0 appearance-none rounded-xl border border-white/10 bg-cout-black px-2 font-mono text-base text-neutral-100 focus:border-cout-gold focus:outline-none"
      />
    </div>
  );
}

function Grade({ dados }: { dados: DadosAjustes }) {
  const { executar, ocupado } = usePainel();
  const [grade, setGrade] = useState<GradeSemanal>(() => structuredClone(dados.config.grade));
  const [duracao, setDuracao] = useState(String(dados.config.duracaoSlotMin));
  const [turnos, setTurnos] = useState<Turno[]>(() => dados.config.turnos.map((t) => ({ ...t })));
  const [erro, setErro] = useState<string | null>(null);

  const mudarDia = (i: number, parcial: Partial<GradeDia>) =>
    setGrade((g) => g.map((d, j) => (j === i ? { ...d, ...parcial } : d)) as GradeSemanal);
  const mudarTurno = (i: number, parcial: Partial<Turno>) =>
    setTurnos((ts) => ts.map((t, j) => (j === i ? { ...t, ...parcial } : t)));

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    const duracaoSlotMin = Number(duracao);
    if (!Number.isInteger(duracaoSlotMin) || duracaoSlotMin < 10 || duracaoSlotMin > 240) {
      return setErro('Intervalo da grade: de 10 a 240 minutos.');
    }
    const limpa = grade.map((d) => ({
      aberto: d.aberto,
      abertura: d.abertura,
      fechamento: d.fechamento,
      ...(d.intervaloInicio && d.intervaloFim ? { intervaloInicio: d.intervaloInicio, intervaloFim: d.intervaloFim } : {}),
    }));
    await executar(() => salvarGradeAction({ grade: limpa, duracaoSlotMin, turnos }), 'Horário de funcionamento salvo');
  }

  return (
    <section>
      <TituloSecao>
        <span className="flex items-center gap-2">
          <Clock className="size-5 text-cout-gold" aria-hidden /> Funcionamento
        </span>
      </TituloSecao>
      <form onSubmit={salvar} noValidate className="space-y-3">
        <div className={`${card} p-4`}>
          <label htmlFor="aj-slot" className={label}>
            Intervalo da grade (minutos)
          </label>
          <div className="grid grid-cols-4 gap-2">
            {['30', '40', '45', '60'].map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={duracao === v}
                onClick={() => setDuracao(v)}
                className={`h-12 rounded-xl border text-base font-semibold ${
                  duracao === v ? 'border-cout-gold bg-cout-gold text-black' : 'border-white/10 bg-cout-black text-neutral-200'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
          <input
            id="aj-slot"
            className={`${input} mt-2`}
            inputMode="numeric"
            value={duracao}
            onChange={(e) => setDuracao(e.target.value.replace(/\D/g, '').slice(0, 3))}
            aria-describedby="aj-slot-ajuda"
          />
          <p id="aj-slot-ajuda" className="mt-1.5 text-xs text-neutral-500">
            Agendamentos já marcados mantêm a duração com que foram criados.
          </p>
        </div>

        {grade.map((d, i) => (
          <div key={DIAS[i]} className={`${card} space-y-3 p-4`}>
            <Interruptor
              ligado={d.aberto}
              onChange={(aberto) => mudarDia(i, { aberto })}
              rotulo={DIAS[i]}
              descricao={d.aberto ? `${d.abertura} às ${d.fechamento}` : 'Fechado'}
            />
            {d.aberto && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <CampoHora id={`ab-${i}`} rotulo="Abre" valor={d.abertura} onChange={(v) => mudarDia(i, { abertura: v })} />
                  <CampoHora id={`fe-${i}`} rotulo="Fecha" valor={d.fechamento} onChange={(v) => mudarDia(i, { fechamento: v })} />
                </div>
                <label className="flex min-h-11 items-center gap-3 text-sm text-neutral-200">
                  <input
                    type="checkbox"
                    checked={!!d.intervaloInicio}
                    onChange={(e) =>
                      mudarDia(
                        i,
                        e.target.checked
                          ? { intervaloInicio: '12:00', intervaloFim: '13:00' }
                          : { intervaloInicio: undefined, intervaloFim: undefined },
                      )
                    }
                    className="size-5 accent-[#D4AF37]"
                  />
                  Pausa para almoço
                </label>
                {d.intervaloInicio && (
                  <div className="grid grid-cols-2 gap-2">
                    <CampoHora
                      id={`ii-${i}`}
                      rotulo="Almoço de"
                      valor={d.intervaloInicio}
                      onChange={(v) => mudarDia(i, { intervaloInicio: v })}
                    />
                    <CampoHora
                      id={`if-${i}`}
                      rotulo="até"
                      valor={d.intervaloFim ?? ''}
                      onChange={(v) => mudarDia(i, { intervaloFim: v })}
                    />
                  </div>
                )}
              </>
            )}
          </div>
        ))}

        <div className={`${card} space-y-3 p-4`}>
          <p className="font-semibold text-neutral-100">Turnos (para bloquear com um toque)</p>
          {turnos.map((t, i) => (
            <div key={t.id} className="grid grid-cols-2 items-end gap-2 border-b border-white/5 pb-3 last:border-0 last:pb-0">
              <div className="col-span-2 min-w-0">
                <label htmlFor={`tn-${t.id}`} className="mb-1 block text-xs text-neutral-400">
                  Nome
                </label>
                <input
                  id={`tn-${t.id}`}
                  className="h-12 w-full min-w-0 rounded-xl border border-white/10 bg-cout-black px-3 text-base text-neutral-100 focus:border-cout-gold focus:outline-none"
                  value={t.nome}
                  maxLength={20}
                  onChange={(e) => mudarTurno(i, { nome: e.target.value })}
                />
              </div>
              <CampoHora id={`ti-${t.id}`} rotulo="Início" valor={t.inicio} onChange={(v) => mudarTurno(i, { inicio: v })} />
              <CampoHora id={`tf-${t.id}`} rotulo="Fim" valor={t.fim} onChange={(v) => mudarTurno(i, { fim: v })} />
            </div>
          ))}
        </div>

        {erro && (
          <p role="alert" className="text-sm text-red-400">
            {erro}
          </p>
        )}
        <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10">
          <button type="submit" disabled={ocupado} aria-busy={ocupado} className={btnPrimary}>
            <Save className="size-5" aria-hidden /> {ocupado ? 'Salvando…' : 'Salvar funcionamento'}
          </button>
        </div>
      </form>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Serviços                                                            */
/* ------------------------------------------------------------------ */

function Servicos({ servicos }: { servicos: ServicoAvulso[] }) {
  const [form, setForm] = useState<'novo' | ServicoAvulso | null>(null);
  return (
    <section>
      <TituloSecao>
        <span className="flex items-center gap-2">
          <Scissors className="size-5 text-cout-gold" aria-hidden /> Serviços avulsos
        </span>
      </TituloSecao>
      <ul className="space-y-2">
        {servicos.map((s) => (
          <li key={s.id} className={`${card} flex items-center gap-3 p-3 ${s.ativo ? '' : 'opacity-60'}`}>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-neutral-100">
                {s.nome} {!s.ativo && <span className="text-xs font-normal text-neutral-400">(inativo)</span>}
              </p>
              <p className="text-xs break-words text-neutral-400">
                {formatarBRL(s.precoCentavos)} · {s.duracaoMin} min
                {s.componentes.length > 1 ? ` · combo: ${descreverServicos(s.componentes, servicos)}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setForm(s)}
              aria-label={`Editar ${s.nome}`}
              className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-white/10 text-neutral-200 hover:bg-white/5"
            >
              <Pencil className="size-5" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => setForm('novo')} className={`${btnSecondary} mt-3`}>
        <Plus className="size-5" aria-hidden /> Criar novo serviço
      </button>
      <p className="mt-2 text-xs text-neutral-500">
        Combos (ex.: Cabelo + Barba) têm preço próprio quando o cliente escolhe exatamente esses serviços.
      </p>

      <Sheet open={!!form} onClose={() => setForm(null)} title={form === 'novo' ? 'Novo serviço' : 'Editar serviço'}>
        {form && (
          <FormServico
            key={form === 'novo' ? 'novo' : form.id}
            servico={form === 'novo' ? undefined : form}
            catalogo={servicos}
            onClose={() => setForm(null)}
          />
        )}
      </Sheet>
    </section>
  );
}

function FormServico({
  servico,
  catalogo,
  onClose,
}: {
  servico?: ServicoAvulso;
  catalogo: ServicoAvulso[];
  onClose: () => void;
}) {
  const { executar, ocupado } = usePainel();
  const ehComboExistente = !!servico && servico.componentes.length > 1;
  const [tipo, setTipo] = useState<'individual' | 'combo'>(ehComboExistente ? 'combo' : 'individual');
  const [nome, setNome] = useState(servico?.nome ?? '');
  const [descricao, setDescricao] = useState(servico?.descricao ?? '');
  const [preco, setPreco] = useState(servico ? centavosParaTexto(servico.precoCentavos) : '');
  const [duracao, setDuracao] = useState(String(servico?.duracaoMin ?? 45));
  const [combo, setCombo] = useState<ServicoBase[]>(ehComboExistente ? servico.componentes : []);
  const [ativo, setAtivo] = useState(servico?.ativo ?? true);
  const [erro, setErro] = useState<string | null>(null);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (nome.trim().length < 2) return setErro('Informe o nome do serviço.');
    const precoCentavos = paraCentavos(preco);
    if (precoCentavos === null) return setErro('Informe o preço.');
    const duracaoMin = Number(duracao);
    if (!Number.isInteger(duracaoMin) || duracaoMin < 5 || duracaoMin > 480) return setErro('Duração: de 5 a 480 minutos.');
    if (tipo === 'combo' && combo.length < 2) return setErro('Um combo precisa de pelo menos 2 serviços.');
    const ok = await executar(
      () =>
        salvarServicoAction({
          id: servico?.id,
          nome: nome.trim(),
          descricao: descricao.trim() || undefined,
          precoCentavos,
          duracaoMin,
          ativo,
          combo: tipo === 'combo' ? combo : undefined,
        }),
      servico ? 'Serviço atualizado' : 'Serviço criado',
    );
    if (ok) onClose();
  }

  return (
    <form onSubmit={salvar} noValidate className="space-y-4 pb-2">
      {!servico && (
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Tipo de serviço">
          {(['individual', 'combo'] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={tipo === t}
              onClick={() => setTipo(t)}
              className={`h-12 rounded-xl border text-base font-semibold ${
                tipo === t ? 'border-cout-gold bg-cout-gold text-black' : 'border-white/10 bg-cout-black text-neutral-200'
              }`}
            >
              {t === 'individual' ? 'Serviço' : 'Combo'}
            </button>
          ))}
        </div>
      )}
      <div>
        <label htmlFor="sv-nome" className={label}>
          Nome
        </label>
        <input
          id="sv-nome"
          className={input}
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          maxLength={40}
          autoComplete="off"
          placeholder={tipo === 'combo' ? 'Ex.: Cabelo + Pigmentação' : 'Ex.: Pigmentação'}
        />
      </div>
      <div>
        <label htmlFor="sv-desc" className={label}>
          Descrição (opcional)
        </label>
        <textarea
          id="sv-desc"
          className={`${input} h-24 py-3`}
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
          maxLength={200}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <CampoPreco id="sv-preco" rotulo="Preço" valor={preco} onChange={setPreco} />
        <div>
          <label htmlFor="sv-dur" className={label}>
            Duração (min)
          </label>
          <input
            id="sv-dur"
            className={input}
            inputMode="numeric"
            value={duracao}
            onChange={(e) => setDuracao(e.target.value.replace(/\D/g, '').slice(0, 3))}
          />
        </div>
      </div>
      {tipo === 'combo' && (
        <div>
          <p className={label}>Serviços do combo</p>
          <SeletorServicos valor={combo} onChange={setCombo} catalogo={catalogo} />
        </div>
      )}
      <Interruptor
        ligado={ativo}
        onChange={setAtivo}
        rotulo={ativo ? 'Serviço ativo' : 'Serviço inativo'}
        descricao={ativo ? 'Aparece no site e no agendamento.' : 'Some do site; o histórico é mantido.'}
      />
      {erro && (
        <p role="alert" className="text-sm text-red-400">
          {erro}
        </p>
      )}
      <div className="sticky bottom-0 -mx-5 bg-cout-graphite px-5 pt-2 pb-1">
        <button type="submit" disabled={ocupado} aria-busy={ocupado} className={btnPrimary}>
          <Save className="size-5" aria-hidden /> {ocupado ? 'Salvando…' : 'Salvar serviço'}
        </button>
      </div>
    </form>
  );
}
