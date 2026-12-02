/**
 * Apoio aos testes: repositório em memória limpo, já com os planos oficiais e
 * os serviços avulsos (o mesmo que o seed grava no banco). Sem dados fictícios.
 */
import { diaDaSemana, hojeNaBarbearia, somarDias } from '@/lib/datetime';
import { SERVICOS_PADRAO } from '@/lib/padroes';
import { PLANOS } from '@/lib/plans';
import { setRepositorio } from './repositorio';
import { criarRepositorioMemoria } from './repositorio-memoria';

export function usarBancoEmMemoria(): void {
  setRepositorio(criarRepositorioMemoria({ planos: [...PLANOS], servicos: [...SERVICOS_PADRAO] }));
}

/** Próximo dia útil (seg–sex) a partir de depois de amanhã. */
export function proximoDiaUtil(): string {
  let d = somarDias(hojeNaBarbearia(), 2);
  while ([0, 6].includes(diaDaSemana(d))) d = somarDias(d, 1);
  return d;
}
