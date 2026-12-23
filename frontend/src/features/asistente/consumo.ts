import { t } from '@lingui/core/macro';

import { nombreMes } from '@/utils/calendario';

import type { OperacionIa, RespuestaConsumo } from './contrato';

/** "1 petición" o "N peticiones" (sin Intl.PluralRules: Hermes no siempre lo trae). */
export const textoPeticiones = (n: number) => (n === 1 ? t`1 petición` : t`${n} peticiones`);

export const NOMBRE_OPERACION: Record<OperacionIa, string> = {
  get consultar() { return t`Consultas del chat`; },
  get analizar_documento() { return t`Análisis de documentos`; },
  get redactar() { return t`Redacción de escritos`; },
};

/**
 * "Diciembre 2026". Se lee del texto de `desde` (ya viene en hora de
 * Ecuador): pasarlo por Date lo movería a la zona del teléfono y el día 1 a
 * medianoche podría caer en el mes anterior.
 */
export function nombrePeriodo(desde: string) {
  const [anio, mes] = desde.split('-');
  const nombre = nombreMes(Number(mes) - 1);
  return `${nombre.charAt(0).toUpperCase()}${nombre.slice(1)} ${anio}`;
}

/** 12500 → "12.500", como se escriben las cifras en Ecuador. Sin Intl: Hermes no siempre lo trae completo. */
export const conMiles = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** Qué parte de los tokens del mes se fue en cada operación (0 a 100), en el orden del servidor. */
export function repartoPorOperacion(consumo: RespuestaConsumo) {
  return consumo.porOperacion.map((o) => ({
    ...o,
    nombre: NOMBRE_OPERACION[o.operacion],
    porcentaje: consumo.tokensTotales > 0 ? Math.round((o.tokensTotales / consumo.tokensTotales) * 100) : 0,
  }));
}
