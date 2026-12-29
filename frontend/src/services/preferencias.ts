import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { almacenSeguro } from './almacen-seguro';

type EstadoPreferencias = {
  /** "Animaciones reducidas" de Ajustes: detiene figuras, olas y textos en movimiento. */
  animacionesReducidas: boolean;
  cambiarAnimacionesReducidas: (activo: boolean) => void;
  /** Lo último que buscó en este teléfono (Búsqueda → Recientes), lo más nuevo primero. */
  busquedasRecientes: string[];
  recordarBusqueda: (texto: string) => void;
  olvidarBusquedas: () => void;
};

export const CLAVE_PREFERENCIAS = 'leggal.preferencias';
export const MAXIMO_RECIENTES = 5;

// Preferencias de este teléfono (no de la cuenta): se guardan aquí y no viajan
// al servidor. Sobreviven al cierre de sesión, como el brillo o el idioma.
export const usePreferencias = create<EstadoPreferencias>()(
  persist(
    (set) => ({
      animacionesReducidas: false,
      cambiarAnimacionesReducidas: (animacionesReducidas) => set({ animacionesReducidas }),
      busquedasRecientes: [],
      recordarBusqueda: (texto) =>
        set(({ busquedasRecientes }) => {
          const limpio = texto.trim();
          if (!limpio) return {};
          return {
            busquedasRecientes: [limpio, ...busquedasRecientes.filter((b) => b.toLowerCase() !== limpio.toLowerCase())].slice(
              0,
              MAXIMO_RECIENTES,
            ),
          };
        }),
      olvidarBusquedas: () => set({ busquedasRecientes: [] }),
    }),
    {
      name: CLAVE_PREFERENCIAS,
      storage: createJSONStorage(() => almacenSeguro),
      partialize: ({ animacionesReducidas, busquedasRecientes }) => ({ animacionesReducidas, busquedasRecientes }),
    },
  ),
);
