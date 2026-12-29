import { useEffect, useState } from 'react';

/** El valor, pero recién cuando deja de cambiar por `ms` (para no pedir al servidor en cada letra). */
export function useConRetraso<T>(valor: T, ms = 300) {
  const [retrasado, setRetrasado] = useState(valor);
  useEffect(() => {
    const reloj = setTimeout(() => setRetrasado(valor), ms);
    return () => clearTimeout(reloj);
  }, [valor, ms]);
  return retrasado;
}
