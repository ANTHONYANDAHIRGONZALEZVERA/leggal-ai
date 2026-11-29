import { useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';

/**
 * Respaldo por si el aviso de fin de transición no llega: la primera pantalla
 * (sin transición), las pestañas y los cambios de grupo. Un poco más que lo
 * que dura una transición de Android (~300 ms).
 */
export const ESPERA_MAXIMA_TRANSICION_MS = 400;

/**
 * true cuando la pantalla terminó de entrar. Lo usan las decoraciones pesadas
 * (esferas, anillo y ondas con Skia) para dibujarse después de la transición:
 * si se dibujan mientras la pantalla se desliza, el celular tiene que hacer
 * las dos cosas a la vez y en uno de gama baja la transición se traba.
 */
export function useTrasTransicion() {
  const navegacion = useNavigation();
  const [lista, setLista] = useState(false);

  useEffect(() => {
    if (lista) return;
    const respaldo = setTimeout(() => setLista(true), ESPERA_MAXIMA_TRANSICION_MS);
    // Solo las pantallas de un Stack avisan; en otras, el respaldo basta.
    const quitar = navegacion.addListener?.('transitionEnd' as never, (evento: { data?: { closing?: boolean } }) => {
      if (!evento.data?.closing) setLista(true);
    });
    return () => {
      clearTimeout(respaldo);
      quitar?.();
    };
  }, [lista, navegacion]);

  return lista;
}
