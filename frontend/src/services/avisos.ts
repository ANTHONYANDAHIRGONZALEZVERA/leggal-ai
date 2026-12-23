import { create } from 'zustand';

// Avisos breves de toda la app (F25): "llega pronto", "Guardado", un error.
// Se decidió no usar sonner-native ni react-native-toast-message: el aviso
// propio ya tiene el estilo del diseño, corre en el hilo de UI y no suma
// dependencias. Cualquier pantalla llama a `avisar(...)` y el anfitrión
// (`AvisosAnfitrion`, montado una vez en app/_layout.tsx) lo muestra.

export type TipoAviso = 'info' | 'exito' | 'error';

export type Aviso = {
  /** Distinto en cada llamada: el mismo texto dos veces se vuelve a mostrar. */
  id: number;
  mensaje: string;
  tipo: TipoAviso;
};

type EstadoAvisos = {
  actual: Aviso | null;
  quitar: () => void;
};

let siguiente = 0;

export const useAvisos = create<EstadoAvisos>((set) => ({
  actual: null,
  // Al llegar otro aviso, el anfitrión cancela el reloj del anterior: el que
  // quita siempre es el del aviso que se está viendo.
  quitar: () => set({ actual: null }),
}));

/** Muestra un aviso breve. Uno nuevo reemplaza al que se estaba viendo. */
export function avisar(mensaje: string, tipo: TipoAviso = 'info') {
  siguiente += 1;
  useAvisos.setState({ actual: { id: siguiente, mensaje, tipo } });
}
