import { useSyncExternalStore } from 'react';
import { Appearance } from 'react-native';

import { type ModoTema } from '@/theme';

import { usePreferencias } from './preferencias';

/** Lo que se le dice al sistema: así el teclado, los avisos y las hojas nativas también cambian. */
const AL_SISTEMA = { claro: 'light', oscuro: 'dark' } as const;

/** Cambia el tema desde Ajustes. Primero se avisa al sistema y después se guarda. */
export function elegirTema(tema: ModoTema) {
  Appearance.setColorScheme(AL_SISTEMA[tema]);
  usePreferencias.getState().cambiarTema(tema);
}

/** Al abrir la app: el sistema se entera del tema guardado. */
export function avisarTemaAlSistema() {
  Appearance.setColorScheme(AL_SISTEMA[temaGuardado(usePreferencias.getState().tema)]);
}

/** Ya se leyeron las preferencias guardadas (el tema hace falta antes de dibujar nada). */
export function usePreferenciasLeidas() {
  return useSyncExternalStore(
    (avisar) => usePreferencias.persist.onFinishHydration(avisar),
    () => usePreferencias.persist.hasHydrated(),
  );
}

/** Solo hay Claro y Oscuro. Cualquier otro valor guardado (de una versión anterior) es Claro. */
export const temaGuardado = (tema: unknown): ModoTema => (tema === 'oscuro' ? 'oscuro' : 'claro');

/** El tema elegido en Ajustes (Claro por defecto, aunque el celular esté en oscuro). */
export function useModoTema(): ModoTema {
  return temaGuardado(usePreferencias((p) => p.tema));
}
