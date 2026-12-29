import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { leerCarga } from '@/services/api/jwt';
import { almacenArchivo } from '@/services/almacen-archivo';
import { useSesion } from '@/services/sesion';

import { MAXIMOS_IA, type Conversacion, type ConversacionResumen, type MensajeHistorial } from './contrato';

// Historial del asistente en este teléfono: el servidor no guarda el texto de
// las consultas (docs/api/ia.md). Va separado por persona y por empresa, para
// que cambiar de espacio o de cuenta no muestre conversaciones de otro lado,
// y se borra al cerrar sesión (los chats pueden tener datos de clientes).

export const CLAVE_HISTORIAL = 'leggal.asistente';
/** Lo que guarda el teléfono como mucho; lo más viejo se descarta. */
export const MAXIMO_CONVERSACIONES = 50;
export const MAXIMO_MENSAJES = 100;

type EstadoHistorial = {
  /** "usuarioId:empresaId" → sus conversaciones, la más nueva primero. */
  porCuenta: Record<string, Conversacion[]>;
  guardar: (cuenta: string, conversacion: Conversacion) => void;
  borrar: (cuenta: string, id: string) => void;
  olvidarTodo: () => void;
};

export const useHistorialAsistente = create<EstadoHistorial>()(
  persist(
    (set) => ({
      porCuenta: {},
      guardar: (cuenta, c) =>
        set(({ porCuenta }) => {
          const recortada = { ...c, mensajes: c.mensajes.slice(-MAXIMO_MENSAJES) };
          const otras = (porCuenta[cuenta] ?? []).filter((x) => x.id !== c.id);
          return { porCuenta: { ...porCuenta, [cuenta]: [recortada, ...otras].slice(0, MAXIMO_CONVERSACIONES) } };
        }),
      borrar: (cuenta, id) =>
        set(({ porCuenta }) => ({ porCuenta: { ...porCuenta, [cuenta]: (porCuenta[cuenta] ?? []).filter((x) => x.id !== id) } })),
      olvidarTodo: () => set({ porCuenta: {} }),
    }),
    {
      name: CLAVE_HISTORIAL,
      storage: createJSONStorage(() => almacenArchivo),
      partialize: ({ porCuenta }) => ({ porCuenta }),
    },
  ),
);

/** De quién es el historial que se ve: la persona y la empresa del token. */
export function useCuentaAsistente() {
  return useSesion((s) => {
    const usuario = s.usuario?.id;
    const tid = s.tokens ? leerCarga(s.tokens.acceso)?.tid : null;
    return usuario && typeof tid === 'string' ? `${usuario}:${tid}` : null;
  });
}

const SIN_CONVERSACIONES: Conversacion[] = [];

export function useConversaciones(): Conversacion[] {
  const cuenta = useCuentaAsistente();
  return useHistorialAsistente((s) => (cuenta ? (s.porCuenta[cuenta] ?? SIN_CONVERSACIONES) : SIN_CONVERSACIONES));
}

export function resumir(c: Conversacion): ConversacionResumen {
  const { mensajes, redaccion, ...resto } = c;
  const ultimo = redaccion ? redaccion.borrador : (mensajes.at(-1)?.texto ?? '');
  return { ...resto, ultimo: ultimo.replace(/\s+/g, ' ').slice(0, 90) };
}

/** Los mensajes que viajan como `historial`: los últimos 20, recortados al tope del servidor. */
export function historialParaEnviar(c: Conversacion): MensajeHistorial[] {
  return c.mensajes.slice(-MAXIMOS_IA.mensajesHistorial).map((m) => ({
    rol: m.rol === 'persona' ? 'usuario' : 'asistente',
    contenido: m.texto.slice(0, MAXIMOS_IA.mensajeHistorial),
  }));
}

/** Título de la conversación: el inicio de la primera pregunta. */
export const tituloDe = (texto: string) => {
  const limpio = texto.replace(/\s+/g, ' ').trim();
  return limpio.length > 60 ? `${limpio.slice(0, 57)}…` : limpio;
};

let contador = 0;
export const idLocal = (prefijo: string) => `${prefijo}-${Date.now().toString(36)}-${(contador++).toString(36)}`;
