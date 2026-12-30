import { t } from '@lingui/core/macro';
import { useState } from 'react';
import { Alert } from 'react-native';

import { ErrorApi, mensajeGenerico } from '@/services/api';
import { pedirTokenGoogle } from '@/services/google';
import { useSesion } from '@/services/sesion';

import { entrarConGoogle } from './api';

type Opciones = {
  /**
   * "Crea tu cuenta": si la casilla de los Términos ya está marcada, se manda
   * junto con el token y no hace falta preguntar de nuevo.
   */
  terminosAceptados?: () => boolean;
};

/**
 * Pregunta si acepta los Términos antes de crear la cuenta con Google: el
 * backend no crea una cuenta sin esa aceptación (igual que "Crea tu cuenta").
 */
export function confirmarTerminos(): Promise<boolean> {
  return new Promise((resolver) => {
    Alert.alert(
      t`Crea tu cuenta con Google`,
      t`Para continuar, acepta los Términos y la Política de privacidad y tratamiento de datos de Leggal AI.`,
      [
        { text: t`Cancelar`, style: 'cancel', onPress: () => resolver(false) },
        { text: t`Acepto`, onPress: () => resolver(true) },
      ],
      { cancelable: true, onDismiss: () => resolver(false) },
    );
  });
}

// "Continuar con Google" en "Bienvenido de nuevo" y "Crea tu cuenta" (F29).
// Igual que useEnvioSesion, no navega: al guardar la sesión, app/_layout.tsx
// lleva a Inicio o al onboarding (una cuenta nueva no lo tiene completo).
export function useEntrarConGoogle({ terminosAceptados }: Opciones = {}) {
  const iniciar = useSesion((s) => s.iniciar);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string>();

  async function entrar() {
    if (cargando) return;
    setError(undefined);
    setCargando(true);
    try {
      const resultado = await pedirTokenGoogle();
      if (resultado.tipo === 'cancelado') return;
      if (resultado.tipo === 'no_disponible') {
        setError(resultado.mensaje);
        return;
      }
      try {
        iniciar(await entrarConGoogle(resultado.idToken, terminosAceptados?.() ?? false));
      } catch (fallo) {
        // Cuenta nueva: se piden los Términos y se repite con el mismo token
        // (Google lo deja usar durante una hora).
        if (!(fallo instanceof ErrorApi && fallo.codigo === 'TERMINOS_REQUERIDOS')) throw fallo;
        if (!(await confirmarTerminos())) return;
        iniciar(await entrarConGoogle(resultado.idToken, true));
      }
    } catch (fallo) {
      setError(fallo instanceof ErrorApi ? fallo.message : mensajeGenerico());
    } finally {
      setCargando(false);
    }
  }

  return { entrar, cargando, error };
}
