import { createContext } from 'react';

/**
 * true mientras algo tapa la pantalla sin cambiar de ruta (un `Modal`, que es
 * otra ventana). Para la navegación la pantalla de atrás sigue al frente, así
 * que sus decoraciones seguirían animándose sin verse: en gama baja el
 * teléfono pintaba las dos ventanas a la vez (Inicio con el permiso del
 * micrófono abierto: 98 % de cuadros lentos; el mismo modal en el chat: 2 %).
 * Quien abre el modal envuelve su contenido con
 * `<PausaDeFondo value={abierto}>` y `useEnPausa` lo respeta.
 */
export const PausaDeFondo = createContext(false);
