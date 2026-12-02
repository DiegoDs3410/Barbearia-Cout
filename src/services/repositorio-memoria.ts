/**
 * Repositório em memória — usado nos testes unitários (sem banco).
 * Mesmo contrato de src/services/repositorio-prisma.ts.
 */
import type {
  Agendamento,
  Assinatura,
  Bloqueio,
  ClienteFixo,
  Configuracoes,
  FixoExcecao,
  Plano,
  ServicoAvulso,
} from '@/types/models';
import type { Periodo, Repositorio } from './repositorio';

const clone = <T,>(v: T): T => structuredClone(v);
const noPeriodo = (data: string, p?: Periodo) => !p || (data >= p.de && data <= p.ate);

export function criarRepositorioMemoria(inicial?: { planos?: Plano[]; servicos?: ServicoAvulso[] }): Repositorio {
  let seq = 0;
  const id = () => `m${(++seq).toString(36)}`;
  const agoraISO = () => new Date().toISOString();

  let config: Configuracoes | null = null;
  let servicos: ServicoAvulso[] = clone(inicial?.servicos ?? []);
  const planos: Plano[] = clone(inicial?.planos ?? []);
  let assinaturas: Assinatura[] = [];
  let fixos: ClienteFixo[] = [];
  let excecoes: FixoExcecao[] = [];
  let bloqueios: Bloqueio[] = [];
  const agendamentos: Agendamento[] = [];

  const achar = <T extends { id: string }>(lista: T[], alvo: string, nome: string): T => {
    const item = lista.find((x) => x.id === alvo);
    if (!item) throw new Error(`${nome} não encontrado`);
    return item;
  };

  return {
    async lerConfiguracoes() {
      return config ? clone(config) : null;
    },
    async gravarConfiguracoes(c) {
      config = clone(c);
    },

    async listarServicos() {
      return clone(servicos);
    },
    async salvarServico(s) {
      const idx = servicos.findIndex((x) => x.id === s.id);
      if (idx >= 0) servicos[idx] = clone(s);
      else servicos.push(clone(s));
      return clone(s);
    },
    async removerServico(alvo) {
      servicos = servicos.filter((s) => s.id !== alvo);
    },

    async listarPlanos() {
      return clone(planos);
    },
    async atualizarPrecoPlano(planoId, preco) {
      achar(planos, planoId, 'Plano').precoCentavos = preco;
    },

    async listarAssinaturas(filtro) {
      return clone(
        assinaturas.filter(
          (a) =>
            (!filtro?.whatsapp || a.whatsapp === filtro.whatsapp) &&
            (!filtro?.status || filtro.status.includes(a.status)),
        ),
      );
    },
    async getAssinatura(alvo) {
      const a = assinaturas.find((x) => x.id === alvo);
      return a ? clone(a) : null;
    },
    async inserirAssinatura(dados) {
      const nova: Assinatura = { ...clone(dados), id: id(), criadoEm: agoraISO() };
      assinaturas.push(nova);
      return clone(nova);
    },
    async atualizarAssinatura(alvo, parcial) {
      const a = achar(assinaturas, alvo, 'Assinatura');
      Object.assign(a, clone(parcial));
      return clone(a);
    },
    async removerAssinatura(alvo) {
      assinaturas = assinaturas.filter((a) => a.id !== alvo);
    },
    async expirarVencidas(agora) {
      for (const a of assinaturas) {
        if (a.status === 'ATIVA' && a.fim && new Date(a.fim).getTime() <= agora.getTime()) {
          a.status = 'EXPIRADA';
          a.creditosRestantes = 0;
        }
      }
    },

    async listarClientesFixos() {
      return clone(fixos);
    },
    async getClienteFixo(alvo) {
      const f = fixos.find((x) => x.id === alvo);
      return f ? clone(f) : null;
    },
    async inserirClienteFixo(dados) {
      const novo: ClienteFixo = { ...clone(dados), id: id(), criadoEm: agoraISO() };
      fixos.push(novo);
      return clone(novo);
    },
    async atualizarClienteFixo(alvo, dados) {
      const f = achar(fixos, alvo, 'Cliente fixo');
      Object.assign(f, clone(dados));
      return clone(f);
    },
    async removerClienteFixo(alvo) {
      fixos = fixos.filter((f) => f.id !== alvo);
      excecoes = excecoes.filter((e) => e.clienteFixoId !== alvo);
    },
    async listarExcecoesFixos(periodo) {
      return clone(excecoes.filter((e) => noPeriodo(e.data, periodo)));
    },
    async inserirExcecaoFixo(clienteFixoId, data) {
      const ja = excecoes.find((e) => e.clienteFixoId === clienteFixoId && e.data === data);
      if (ja) return clone(ja);
      const nova: FixoExcecao = { id: id(), clienteFixoId, data };
      excecoes.push(nova);
      return clone(nova);
    },
    async removerExcecaoFixo(alvo) {
      excecoes = excecoes.filter((e) => e.id !== alvo);
    },

    async listarBloqueios(periodo) {
      return clone(bloqueios.filter((b) => noPeriodo(b.data, periodo)));
    },
    async inserirBloqueio(dados) {
      const novo: Bloqueio = { ...clone(dados), id: id(), criadoEm: agoraISO() };
      bloqueios.push(novo);
      return clone(novo);
    },
    async removerBloqueio(alvo) {
      bloqueios = bloqueios.filter((b) => b.id !== alvo);
    },

    async listarAgendamentos(filtro) {
      return clone(
        agendamentos.filter(
          (a) =>
            (!filtro?.data || a.data === filtro.data) &&
            noPeriodo(a.data, filtro?.periodo) &&
            (!filtro?.whatsapp || a.whatsapp === filtro.whatsapp) &&
            (!filtro?.status || filtro.status.includes(a.status)),
        ),
      );
    },
    async getAgendamento(alvo) {
      const a = agendamentos.find((x) => x.id === alvo);
      return a ? clone(a) : null;
    },
    async inserirAgendamentoComTrava(dados, validar) {
      validar(clone(agendamentos.filter((a) => a.data === dados.data)));
      const novo: Agendamento = { ...clone(dados), id: id(), criadoEm: agoraISO() };
      agendamentos.push(novo);
      return clone(novo);
    },
    async atualizarAgendamentoSeStatus(alvo, statusEsperado, parcial) {
      const a = achar(agendamentos, alvo, 'Agendamento');
      if (a.status !== statusEsperado) return null;
      Object.assign(a, clone(parcial));
      if ('assinaturaId' in parcial && parcial.assinaturaId === undefined) delete a.assinaturaId;
      return clone(a);
    },
    async concluirComCredito(agendamentoId, assinaturaId, agora) {
      const ag = achar(agendamentos, agendamentoId, 'Agendamento');
      if (ag.status !== 'AGENDADO') return 'status_mudou';
      const a = assinaturas.find((x) => x.id === assinaturaId);
      if (
        !a ||
        a.status !== 'ATIVA' ||
        a.creditosRestantes <= 0 ||
        !a.fim ||
        new Date(a.fim).getTime() <= agora.getTime()
      ) {
        return 'sem_credito';
      }
      a.creditosRestantes -= 1;
      ag.status = 'CONCLUIDO';
      ag.creditoConsumido = true;
      return 'concluido';
    },
  };
}
