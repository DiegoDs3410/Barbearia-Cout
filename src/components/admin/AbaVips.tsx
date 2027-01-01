'use client';

import { Gem, KeyRound, RefreshCw, Trash2, UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  criarVipAction,
  definirVipAtivoAction,
  listarVipsAction,
  removerVipAction,
  trocarCodigoVipAction,
} from '@/app/actions/admin';
import { CopyButton } from '@/components/ui/CopyButton';
import { Sheet } from '@/components/ui/Sheet';
import { btnPrimary, card, input, label } from '@/components/ui/styles';
import { formatarWhatsapp, mascararTelefone, whatsappValido } from '@/lib/phone';
import type { ClienteVip } from '@/types/models';
import { BotaoWhatsapp, btnAcao, EstadoCarregamento, Etiqueta, TituloSecao, useDadosAdmin, usePainel, Vazio } from './ui';

export function AbaVips() {
  const estado = useDadosAdmin('vips', listarVipsAction);
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Clientes VIP</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Cadastre o cliente e passe o código para ele. No site, ele toca em &quot;Já sou cliente VIP&quot; e digita o
          código.
        </p>
      </div>
      {estado.estado === 'ok' ? <ListaVips vips={estado.dados} /> : <EstadoCarregamento estado={estado} />}
    </div>
  );
}

function mensagemCodigo(v: ClienteVip): string {
  const primeiro = v.nome.split(' ')[0];
  return (
    `Olá ${primeiro}! Você agora é cliente VIP.\n` +
    `Seu código de acesso é: ${v.codigo}\n` +
    `No site, toque em "Já sou cliente VIP" e digite esse código.`
  );
}

function ListaVips({ vips }: { vips: ClienteVip[] }) {
  const { executar, ocupado } = usePainel();
  const [novo, setNovo] = useState(false);
  const ativos = vips.filter((v) => v.ativo);
  const inativos = vips.filter((v) => !v.ativo);

  return (
    <>
      <button type="button" onClick={() => setNovo(true)} className={btnPrimary}>
        <UserPlus className="size-5" aria-hidden /> Cadastrar cliente VIP
      </button>

      <section>
        <TituloSecao>Ativos ({ativos.length})</TituloSecao>
        {ativos.length === 0 ? (
          <Vazio>Nenhum cliente VIP ainda.</Vazio>
        ) : (
          <ul className="space-y-3">
            {ativos.map((v) => (
              <li key={v.id} className={`${card} p-4`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 font-semibold break-words text-neutral-100">
                      <Gem className="size-4 shrink-0 text-cout-gold" aria-hidden /> {v.nome}
                    </p>
                    <p className="text-sm text-neutral-400">{formatarWhatsapp(v.whatsapp)}</p>
                    {v.observacao && <p className="mt-1 text-xs break-words text-neutral-500">{v.observacao}</p>}
                  </div>
                  <BotaoWhatsapp numero={v.whatsapp} compacto mensagem={mensagemCodigo(v)} rotulo={`Enviar o código para ${v.nome}`} />
                </div>
                <div className="mt-3 flex items-center gap-2 rounded-xl border border-cout-gold/30 bg-cout-black px-3 py-2">
                  <KeyRound className="size-4 shrink-0 text-cout-gold" aria-hidden />
                  <span className="flex-1 font-mono text-lg tracking-widest text-cout-gold">{v.codigo}</span>
                </div>
                <div className="mt-2">
                  <CopyButton texto={v.codigo} rotulo="Copiar código" />
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => {
                      if (confirm(`Gerar um código novo para ${v.nome}? O código atual para de funcionar.`)) {
                        executar(() => trocarCodigoVipAction(v.id), 'Código novo gerado');
                      }
                    }}
                    className={`${btnAcao} border border-white/10 text-neutral-200 hover:bg-white/5`}
                  >
                    <RefreshCw className="size-4" aria-hidden /> Novo código
                  </button>
                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => {
                      if (confirm(`Tirar ${v.nome} da lista VIP? O código para de funcionar.`)) {
                        executar(() => definirVipAtivoAction({ id: v.id, ativo: false }), 'Cliente VIP desativado');
                      }
                    }}
                    className={`${btnAcao} border border-red-500/40 text-red-300 hover:bg-red-500/10`}
                  >
                    Desativar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {inativos.length > 0 && (
        <section>
          <TituloSecao>Desativados ({inativos.length})</TituloSecao>
          <ul className="space-y-2">
            {inativos.map((v) => (
              <li key={v.id} className={`${card} flex items-center justify-between gap-2 p-3`}>
                <div className="min-w-0">
                  <p className="truncate text-neutral-200">{v.nome}</p>
                  <Etiqueta className="bg-white/5 text-neutral-400">código desligado</Etiqueta>
                </div>
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => executar(() => definirVipAtivoAction({ id: v.id, ativo: true }), 'Cliente VIP reativado')}
                    className={`${btnAcao} border border-white/10 text-neutral-200 hover:bg-white/5`}
                  >
                    Reativar
                  </button>
                  <button
                    type="button"
                    disabled={ocupado}
                    aria-label={`Excluir ${v.nome}`}
                    onClick={() => {
                      if (confirm(`Excluir o cadastro VIP de ${v.nome}?`)) executar(() => removerVipAction(v.id), 'Cadastro excluído');
                    }}
                    className={`${btnAcao} border border-red-500/40 text-red-300 hover:bg-red-500/10`}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Sheet open={novo} onClose={() => setNovo(false)} title="Novo cliente VIP">
        {novo && <FormNovoVip onClose={() => setNovo(false)} />}
      </Sheet>
    </>
  );
}

function FormNovoVip({ onClose }: { onClose: () => void }) {
  const { executar, ocupado } = usePainel();
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [observacao, setObservacao] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (nome.trim().length < 2) return setErro('Informe o nome.');
    if (!whatsappValido(telefone)) return setErro('Informe um WhatsApp válido com DDD.');
    const ok = await executar(
      () => criarVipAction({ nome, whatsapp: telefone, observacao: observacao.trim() || undefined }),
      'Cliente VIP cadastrado. Envie o código pelo WhatsApp.',
    );
    if (ok) onClose();
  }

  return (
    <form onSubmit={salvar} className="space-y-4">
      <div>
        <label htmlFor="vip-nome" className={label}>
          Nome
        </label>
        <input id="vip-nome" className={input} value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} autoFocus />
      </div>
      <div>
        <label htmlFor="vip-whats" className={label}>
          WhatsApp com DDD
        </label>
        <input
          id="vip-whats"
          className={input}
          value={telefone}
          onChange={(e) => setTelefone(mascararTelefone(e.target.value))}
          inputMode="tel"
          placeholder="(33) 99999-9999"
        />
      </div>
      <div>
        <label htmlFor="vip-obs" className={label}>
          Observação (opcional)
        </label>
        <input id="vip-obs" className={input} value={observacao} onChange={(e) => setObservacao(e.target.value)} maxLength={200} />
      </div>
      {erro && <p className="text-sm text-red-400">{erro}</p>}
      <p className="text-xs text-neutral-500">O código é gerado na hora e aparece na lista.</p>
      <button type="submit" disabled={ocupado} className={btnPrimary}>
        Cadastrar e gerar código
      </button>
    </form>
  );
}
