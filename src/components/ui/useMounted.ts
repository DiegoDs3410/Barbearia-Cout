'use client';

import { useSyncExternalStore } from 'react';

const noop = () => () => {};

/**
 * true só no navegador, depois da hidratação. Use antes de ler o storage
 * (localStorage) para o HTML do servidor e do cliente baterem.
 */
export function useMounted(): boolean {
  return useSyncExternalStore(noop, () => true, () => false);
}
