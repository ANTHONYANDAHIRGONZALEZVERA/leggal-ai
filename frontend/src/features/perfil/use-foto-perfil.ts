import { t } from '@lingui/core/macro';
import { useState } from 'react';
import { Linking } from 'react-native';

import type { Opcion } from '@/components/hoja-opciones';

import { consultarPermisoCamara, elegirFoto, pedirPermisoCamara, type OrigenFoto } from './foto';

/**
 * Pausa antes de abrir la galería o la cámara tras cerrar una hoja o la
 * pantalla de permiso. iOS no deja mostrar una vista mientras otra se está
 * cerrando, y ninguna de las dos avisa cuándo terminó de cerrarse.
 */
export const ESPERA_CIERRE_MS = 400;

const noSePudoAbrir = () => t`No se pudo abrir la cámara ni la galería. Inténtalo de nuevo.`;

/** Pantalla de permiso de cámara: antes del aviso del sistema, o si quedó bloqueado. */
export type AvisoPermiso = 'preguntar' | 'bloqueado' | null;

type Opciones = {
  /** Foto que se ve ahora (archivo local o URL), o null si no hay. */
  foto: string | null;
  /** Qué hacer con la foto ya revisada y preparada: guardarla en el borrador o subirla. */
  alElegir: (uri: string) => void;
  /** Qué hacer al tocar "Quitar foto". */
  alQuitar: () => void;
};

// Flujo de la foto de perfil (onboarding 1/5 y "Editar perfil"): hoja de
// opciones, permiso de cámara explicado antes de pedirlo, y la foto ya
// preparada (cuadrada, sin EXIF). Qué se hace con ella lo decide la pantalla.
export function useFotoPerfil({ foto, alElegir, alQuitar }: Opciones) {
  const [hojaVisible, setHojaVisible] = useState(false);
  const [avisoPermiso, setAvisoPermiso] = useState<AvisoPermiso>(null);
  const [error, setError] = useState<string>();

  const despuesDeCerrar = (accion: () => Promise<void>) => setTimeout(() => void accion(), ESPERA_CIERRE_MS);

  async function abrir(origen: OrigenFoto) {
    setError(undefined);
    let resultado: Awaited<ReturnType<typeof elegirFoto>>;
    try {
      resultado = await elegirFoto(origen);
    } catch {
      setError(noSePudoAbrir());
      return;
    }
    // Fuera del try: un error al subirla lo muestra la pantalla, no "no se pudo abrir".
    if (resultado.estado === 'lista') alElegir(resultado.uri);
    if (resultado.estado === 'invalida') setError(resultado.mensaje);
  }

  async function tomarFoto() {
    const permiso = await consultarPermisoCamara();
    if (permiso === 'concedido') await abrir('camara');
    else setAvisoPermiso(permiso);
  }

  function elegir(accion: () => Promise<void>) {
    setHojaVisible(false);
    despuesDeCerrar(accion);
  }

  const opciones: Opcion[] = [
    { titulo: t`Tomar foto`, onPress: () => elegir(tomarFoto) },
    { titulo: t`Elegir de la galería`, onPress: () => elegir(() => abrir('galeria')) },
    ...(foto
      ? [
          {
            titulo: t`Quitar foto`,
            onPress: () => {
              setHojaVisible(false);
              setError(undefined);
              alQuitar();
            },
          },
        ]
      : []),
  ];

  /** "Permitir cámara" o, si está bloqueado, "Abrir Ajustes". */
  async function permitir() {
    if (avisoPermiso === 'bloqueado') {
      setAvisoPermiso(null);
      await Linking.openSettings();
      return;
    }
    const permiso = await pedirPermisoCamara();
    if (permiso === 'bloqueado') {
      setAvisoPermiso('bloqueado');
      return;
    }
    setAvisoPermiso(null);
    if (permiso === 'concedido') despuesDeCerrar(() => abrir('camara'));
  }

  return {
    foto,
    error,
    hoja: { visible: hojaVisible, opciones, abrir: () => setHojaVisible(true), cerrar: () => setHojaVisible(false) },
    permiso: { aviso: avisoPermiso, permitir, ahoraNo: () => setAvisoPermiso(null) },
  };
}

export type FlujoFotoPerfil = ReturnType<typeof useFotoPerfil>;
