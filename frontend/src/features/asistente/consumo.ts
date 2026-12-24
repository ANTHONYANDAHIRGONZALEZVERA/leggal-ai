import type { OperacionIa, RespuestaConsumo } from './contrato';

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

export const NOMBRE_OPERACION: Record<OperacionIa, string> = {
  consultar: 'Consultas del chat',
  analizar_documento: 'Análisis de documentos',
  redactar: 'Redacción de escritos',
};

/**
 * "Diciembre 2026". Se lee del texto de `desde` (ya viene en hora de
 * Ecuador): pasarlo por Date lo movería a la zona del teléfono y el día 1 a
 * medianoche podría caer en el mes anterior.
 */
export function nombrePeriodo(desde: string) {
  const [anio, mes] = desde.split('-');
  const nombre = MESES[Number(mes) - 1] ?? '';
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
