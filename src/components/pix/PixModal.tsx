'use client';

import { AlertCircle, MessageCircle, ShieldCheck } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useState, type FormEvent } from 'react';
import { CopyButton } from '@/components/ui/CopyButton';
import { Sheet } from '@/components/ui/Sheet';
import { btnPrimary, btnSecondary, input, label } from '@/components/ui/styles';
import { formatarBRL } from '@/lib/money';
import { mascararTelefone, whatsappValido } from '@/lib/phone';
import { contratarPlanoAction, type ContratacaoPublica } from '@/app/actions/publico';
import type { Plano } from '@/types/models';

/** Fluxo "Assinar Plano": Nome + WhatsApp → assinatura PENDENTE → QR Pix + Copia e Cola + comprovante. */
export function PixModal({ plano, onClose }: { plano: Plano | null; onClose: () => void }) {
  return (
    <Sheet open={!!plano} onClose={onClose} title={plano ? `Plano ${plano.nome}` : ''}>
      {/* key: reinicia o formulário ao trocar de plano */}
      {plano && <Conteudo key={plano.id} plano={plano} onClose={onClose} />}
    </Sheet>
  );
}

function Conteudo({ plano, onClose }: { plano: Plano; onClose: () => void }) {
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [resultado, setResultado] = useState<ContratacaoPublica | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (enviando) return;
    setErro(null);
    if (nome.trim().length < 2) return setErro('Informe seu nome.');
    if (!whatsappValido(telefone)) return setErro('Informe um WhatsApp válido com DDD.');
    setEnviando(true);
    try {
      const r = await contratarPlanoAction({ nome, whatsapp: telefone, planoId: plano.id });
      if (r.ok) setResultado(r.dados);
      else setErro(r.erro);
    } catch {
      setErro('Sem conexão. Verifique a internet e tente de novo.');
    } finally {
      setEnviando(false);
    }
  }

  // Valor efetivamente cobrado (calculado no servidor).
  const valor = resultado?.valorCentavos ?? plano.precoCentavos;

  const resumo = (
    <div
      className="mb-5 flex items-center justify-between rounded-2xl border px-4 py-3"
      style={{ borderColor: `${plano.cor}55`, backgroundColor: `${plano.cor}0d` }}
    >
      <div>
        <p className="text-sm text-neutral-400">Valor mensal</p>
        <p className="text-2xl font-bold" style={{ color: plano.cor }}>
          {formatarBRL(valor)}
        </p>
      </div>
      <p className="text-right text-sm text-neutral-300">
        {plano.creditosPorCiclo} atendimentos
        <br />
        <span className="text-neutral-500">a cada 30 dias</span>
      </p>
    </div>
  );

  if (!resultado) {
    return (
      <form onSubmit={enviar} noValidate>
        {resumo}
        <div className="space-y-4">
          <div>
            <label htmlFor="pix-nome" className={label}>
              Seu nome
            </label>
            <input
              id="pix-nome"
              className={input}
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              autoComplete="name"
              placeholder="Nome e sobrenome"
            />
          </div>
          <div>
            <label htmlFor="pix-whats" className={label}>
              WhatsApp
            </label>
            <input
              id="pix-whats"
              className={input}
              value={telefone}
              onChange={(e) => setTelefone(mascararTelefone(e.target.value))}
              inputMode="tel"
              autoComplete="tel-national"
              placeholder="(33) 99999-9999"
            />
            <p className="mt-2 text-xs text-neutral-500">
              É por ele que reconhecemos você ao agendar.
            </p>
          </div>
        </div>
        {erro && (
          <p role="alert" className="mt-4 flex items-start gap-2 text-sm text-red-400">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden /> {erro}
          </p>
        )}
        <button type="submit" disabled={enviando} aria-busy={enviando} className={`${btnPrimary} mt-6`}>
          {enviando ? 'Gerando Pix…' : 'Gerar Pix'}
        </button>
      </form>
    );
  }

  return (
    <div className="pb-2">
      {resumo}
      <ol className="mb-5 space-y-1 text-sm text-neutral-300">
        <li>1. Pague o Pix pelo app do seu banco (QR Code ou Copia e Cola).</li>
        <li>2. Envie o comprovante no WhatsApp.</li>
        <li>3. Seu plano é liberado assim que o barbeiro confirmar.</li>
      </ol>

      <div className="mx-auto mb-5 w-fit rounded-2xl bg-white p-4">
        <QRCodeSVG
          value={resultado.pixPayload}
          size={208}
          level="M"
          title={`QR Code Pix de ${formatarBRL(valor)}`}
        />
      </div>

      <div className="space-y-3">
        <CopyButton texto={resultado.pixPayload} rotulo="Copiar Código Pix (Copia e Cola)" />
        <a href={resultado.linkComprovante} target="_blank" rel="noopener noreferrer" className={`${btnSecondary} px-3 text-[15px] whitespace-nowrap`}>
          <MessageCircle className="size-5 shrink-0" aria-hidden /> Enviar Comprovante no WhatsApp
        </a>
      </div>

      <details className="mt-5 text-sm text-neutral-400">
        <summary className="flex min-h-11 cursor-pointer items-center">Ver código Pix</summary>
        <p className="mt-1 rounded-xl bg-cout-black p-3 font-mono text-xs break-all text-neutral-300 select-all">
          {resultado.pixPayload}
        </p>
      </details>

      <p className="mt-4 flex items-start gap-2 text-xs text-neutral-500">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-cout-gold" aria-hidden />
        Confira se o recebedor é BARBEARIA COUT antes de confirmar o pagamento.
      </p>

      <button type="button" onClick={onClose} className="mt-4 flex min-h-11 w-full items-center justify-center text-sm text-neutral-400 hover:text-white">
        Fechar
      </button>
    </div>
  );
}
