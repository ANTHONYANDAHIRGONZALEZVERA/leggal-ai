import { useState } from 'react';
import { Linking } from 'react-native';

import { consultarPermisoMicrofono, pedirPermisoMicrofono } from './permiso';

/** Pantalla de permiso de micrófono: antes del aviso del sistema, o si quedó bloqueado. */
export type AvisoMicrofono = 'preguntar' | 'bloqueado' | null;

/**
 * Flujo del botón del micrófono del Inicio. Con el permiso ya dado, sigue
 * directo (`alTenerPermiso`). Si falta, primero explica para qué es (pantalla
 * de permiso del diseño) y recién al tocar "Permitir micrófono" muestra el
 * aviso del sistema. Si quedó bloqueado, ofrece abrir Ajustes.
 */
export function useMicrofono({ alTenerPermiso }: { alTenerPermiso: () => void }) {
  const [aviso, setAviso] = useState<AvisoMicrofono>(null);

  async function tocar() {
    try {
      const permiso = await consultarPermisoMicrofono();
      if (permiso === 'concedido') alTenerPermiso();
      else setAviso(permiso);
    } catch {
      // Si el sistema falla al consultar, se explica igual antes de pedirlo.
      setAviso('preguntar');
    }
  }

  /** "Permitir micrófono" o, si está bloqueado, "Abrir Ajustes". */
  async function permitir() {
    if (aviso === 'bloqueado') {
      setAviso(null);
      await Linking.openSettings();
      return;
    }
    try {
      const permiso = await pedirPermisoMicrofono();
      if (permiso === 'bloqueado') {
        setAviso('bloqueado');
        return;
      }
      setAviso(null);
      if (permiso === 'concedido') alTenerPermiso();
    } catch {
      setAviso(null);
    }
  }

  return { aviso, tocar, permitir, ahoraNo: () => setAviso(null) };
}
