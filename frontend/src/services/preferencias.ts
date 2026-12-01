import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { almacenSeguro } from './almacen-seguro';

type EstadoPreferencias = {
  /** "Animaciones reducidas" de Ajustes: detiene figuras, olas y textos en movimiento. */
  animacionesReducidas: boolean;
  cambiarAnimacionesReducidas: (activo: boolean) => void;
};

export const CLAVE_PREFERENCIAS = 'leggal.preferencias';

// Preferencias de este teléfono (no de la cuenta): se guardan aquí y no viajan
// al servidor. Sobreviven al cierre de sesión, como el brillo o el idioma.
export const usePreferencias = create<EstadoPreferencias>()(
  persist(
    (set) => ({
      animacionesReducidas: false,
      cambiarAnimacionesReducidas: (animacionesReducidas) => set({ animacionesReducidas }),
    }),
    {
      name: CLAVE_PREFERENCIAS,
      storage: createJSONStorage(() => almacenSeguro),
      partialize: ({ animacionesReducidas }) => ({ animacionesReducidas }),
    },
  ),
);
