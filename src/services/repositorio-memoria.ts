/**
 * Repositório em memória — usado nos testes unitários (sem banco).
 * Mesmo contrato de src/services/repositorio-prisma.ts.
 */
import type {
  Agendamento,
  Assinatura,
  Bloqueio,
  ClienteFixo,
  ClienteVip,
  Configuracoes,
  FixoExcecao,
  HorarioExtra,
  Plano,
  ServicoAvulso,
} from '@/types/models';
import { semanaDe } from '@/lib/datetime';
import type { ContextoTrava, OpcoesTrava, Periodo, Repositorio } from './repositorio';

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
  let vips: ClienteVip[] = [];
  let excecoes: FixoExcecao[] = [];
  let bloqueios: Bloqueio[] = [];
  let agendamentos: Agendamento[] = [];
  let extras: HorarioExtra[] = [];

  /** Mesmo contexto que o repositório Prisma relê dentro da trava. */
  const contexto = (data: string, opcoes?: OpcoesTrava, excluirId?: string): ContextoTrava => {
    const semana = opcoes?.semana ?? semanaDe(data);
    return {
      agendamentosDaData: clone(agendamentos.filter((a) => a.data === data && a.id !== excluirId)),
      usosDoPlanoNaSemana: opcoes?.assinaturaId
        ? clone(
            agendamentos.filter(
              (a) => a.assinaturaId === opcoes.assinaturaId && a.id !== excluirId && noPeriodo(a.data, semana),
            ),
          )
        : [],
    };
  };
  const devolverCredito = (ag: Agendamento) => {
    const a = ag.assinaturaId ? assinaturas.find((x) => x.id === ag.assinaturaId) : undefined;
    if (a && ag.creditoConsumido) a.creditosRestantes += 1;
  };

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
    async salvarPlano(p) {
      const idx = planos.findIndex((x) => x.id === p.id);
      if (idx >= 0) planos[idx] = clone(p);
      else planos.push(clone(p));
      return clone(p);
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
    async getAssinaturaPorCodigo(codigo) {
      const a = assinaturas.find((x) => x.codigo === codigo);
      return a ? clone(a) : null;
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

    async listarClientesVip() {
      return clone(vips).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    },
    async getClienteVip(alvo) {
      const v = vips.find((x) => x.id === alvo);
      return v ? clone(v) : null;
    },
    async getClienteVipPorCodigo(codigo) {
      const v = vips.find((x) => x.codigo === codigo);
      return v ? clone(v) : null;
    },
    async inserirClienteVip(dados) {
      if (vips.some((v) => v.codigo === dados.codigo)) throw new Error('Código VIP já existe');
      const novo: ClienteVip = { ...clone(dados), id: id(), criadoEm: agoraISO() };
      vips.push(novo);
      return clone(novo);
    },
    async atualizarClienteVip(alvo, parcial) {
      const v = vips.find((x) => x.id === alvo);
      if (!v) throw new Error('Cliente VIP não encontrado');
      if (parcial.codigo && vips.some((x) => x.id !== alvo && x.codigo === parcial.codigo)) throw new Error('Código VIP já existe');
      Object.assign(v, clone(parcial));
      return clone(v);
    },
    async removerClienteVip(alvo) {
      vips = vips.filter((v) => v.id !== alvo);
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

    async listarHorariosExtras(periodo) {
      return clone(
        extras.filter((e) => noPeriodo(e.data, periodo)).sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora)),
      );
    },
    async inserirHorarioExtra(data, hora) {
      const ja = extras.find((e) => e.data === data && e.hora === hora);
      if (ja) return clone(ja);
      const novo: HorarioExtra = { id: id(), data, hora };
      extras.push(novo);
      return clone(novo);
    },
    async removerHorarioExtra(alvo) {
      extras = extras.filter((e) => e.id !== alvo);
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
    async inserirAgendamentoComTrava(dados, validar, opcoes) {
      validar(contexto(dados.data, opcoes));
      const novo: Agendamento = { ...clone(dados), id: id(), criadoEm: agoraISO() };
      agendamentos.push(novo);
      return clone(novo);
    },
    async atualizarAgendamentoComTrava(alvo, dataAlvo, montar, opcoes) {
      const ctx = contexto(dataAlvo, opcoes, alvo);
      const a = achar(agendamentos, alvo, 'Agendamento');
      const { parcial, devolverCredito: devolver } = montar(clone(a), ctx);
      if (devolver) devolverCredito(a);
      Object.assign(a, clone(parcial));
      for (const k of ['assinaturaId', 'expiraEm', 'pagamentoConfirmadoEm'] as const) {
        if (k in parcial && parcial[k] === undefined) delete a[k];
      }
      return clone(a);
    },
    async removerAgendamento(alvo) {
      const a = achar(agendamentos, alvo, 'Agendamento');
      devolverCredito(a);
      agendamentos = agendamentos.filter((x) => x.id !== alvo);
      return clone(a);
    },
    async expirarPagamentosPendentes(agora) {
      for (const a of agendamentos) {
        if (a.status === 'PENDENTE_PAGAMENTO' && a.expiraEm && Date.parse(a.expiraEm) <= agora.getTime()) {
          a.status = 'EXPIRADO';
        }
      }
    },
    async atualizarAgendamentoSeStatus(alvo, statusEsperado, parcial) {
      const a = achar(agendamentos, alvo, 'Agendamento');
      if (a.status !== statusEsperado) return null;
      Object.assign(a, clone(parcial));
      for (const k of ['assinaturaId', 'expiraEm', 'pagamentoConfirmadoEm'] as const) {
        if (k in parcial && parcial[k] === undefined) delete a[k];
      }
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
