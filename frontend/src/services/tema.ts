import { useSyncExternalStore } from 'react';
import { Appearance, useColorScheme } from 'react-native';

import { type ModoTema } from '@/theme';

import { type PreferenciaTema, usePreferencias } from './preferencias';

/** Lo que se le dice al sistema: así el teclado, los avisos y las hojas nativas también cambian. */
const AL_SISTEMA = { claro: 'light', oscuro: 'dark', sistema: 'unspecified' } as const;

/**
 * Cambia el tema desde Ajustes. Primero se avisa al sistema y después se
 * guarda: si fuera al revés, al pasar de "Oscuro" a "Sistema" el celular
 * seguiría diciendo "oscuro" un instante y las pantallas se armarían dos veces.
 */
export function elegirTema(tema: PreferenciaTema) {
  Appearance.setColorScheme(AL_SISTEMA[tema]);
  usePreferencias.getState().cambiarTema(tema);
}

/** Al abrir la app: el sistema se entera del tema guardado. */
export function avisarTemaAlSistema() {
  Appearance.setColorScheme(AL_SISTEMA[usePreferencias.getState().tema]);
}

/** Ya se leyeron las preferencias guardadas (el tema hace falta antes de dibujar nada). */
export function usePreferenciasLeidas() {
  return useSyncExternalStore(
    (avisar) => usePreferencias.persist.onFinishHydration(avisar),
    () => usePreferencias.persist.hasHydrated(),
  );
}

/** Calcula el tema a partir de lo elegido y de cómo está el celular. */
export function modoDeTema(tema: PreferenciaTema, celular: string | null | undefined): ModoTema {
  if (tema !== 'sistema') return tema;
  return celular === 'dark' ? 'oscuro' : 'claro';
}

/** El tema que se ve ahora: lo elegido en Ajustes o, con "Sistema", el del celular. */
export function useModoTema(): ModoTema {
  const tema = usePreferencias((p) => p.tema);
  const celular = useColorScheme();
  return modoDeTema(tema, celular);
}
