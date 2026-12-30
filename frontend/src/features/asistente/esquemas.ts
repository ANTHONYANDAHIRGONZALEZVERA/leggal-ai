import { t } from '@lingui/core/macro';
import { z } from 'zod';

import { conMiles } from './consumo';
import { MAXIMOS_IA, type PedidoAnalisis, type PedidoRedaccion } from './contrato';

// Formularios de "Redactar escrito" y "Analizar documento", con los mismos
// topes del servidor (docs/api/ia.md): así el error se ve antes de gastar una
// petición del límite por minuto.

const hasta = (maximo: number) => t`Máximo ${conMiles(maximo)} caracteres`;

/** Plantillas del diseño RedactarIA; también se puede escribir otra. */
export const PLANTILLAS_ESCRITO = [
  'Contestación a la demanda',
  'Demanda de alimentos',
  'Recurso de apelación',
  'Escrito de prueba',
  'Notificación',
] as const;

export const TIPOS_DOCUMENTO = ['Contrato', 'Sentencia', 'Demanda', 'Otro'] as const;

// Plantillas y tipos viajan al servidor en español; solo se traduce lo que se ve.
export const TITULO_PLANTILLA: Record<(typeof PLANTILLAS_ESCRITO)[number], string> = {
  get 'Contestación a la demanda'() { return t`Contestación a la demanda`; },
  get 'Demanda de alimentos'() { return t`Demanda de alimentos`; },
  get 'Recurso de apelación'() { return t`Recurso de apelación`; },
  get 'Escrito de prueba'() { return t`Escrito de prueba`; },
  get Notificación() { return t`Notificación`; },
};
export const TITULO_TIPO_DOCUMENTO: Record<(typeof TIPOS_DOCUMENTO)[number], string> = {
  get Contrato() { return t`Contrato`; },
  get Sentencia() { return t`Sentencia`; },
  get Demanda() { return t`Demanda`; },
  get Otro() { return t`Otro`; },
};

export const esquemaRedaccion = z
  .object({
    tipoEscrito: z.string().trim().min(1, { error: () => t`Elige o escribe el tipo de escrito` }).max(MAXIMOS_IA.tipo, hasta(MAXIMOS_IA.tipo)),
    jurisdiccion: z.string().trim().max(MAXIMOS_IA.tipo, hasta(MAXIMOS_IA.tipo)),
    instrucciones: z
      .string()
      .trim()
      .min(1, { error: () => t`Cuéntale a la IA qué necesitas` })
      .max(MAXIMOS_IA.instrucciones, hasta(MAXIMOS_IA.instrucciones)),
    partes: z
      .array(
        z.object({
          clave: z.string().trim().max(MAXIMOS_IA.claveParte, hasta(MAXIMOS_IA.claveParte)),
          valor: z.string().trim().max(MAXIMOS_IA.valorParte, hasta(MAXIMOS_IA.valorParte)),
        }),
      )
      .max(MAXIMOS_IA.datosPartes, { error: () => t`Hasta ${MAXIMOS_IA.datosPartes} datos` }),
  })
  .transform(({ tipoEscrito, jurisdiccion, instrucciones, partes }): PedidoRedaccion => {
    // Filas a medio llenar no viajan: sin dato o sin valor no le sirven a la IA.
    const llenas = partes.filter((p) => p.clave && p.valor);
    return {
      tipoEscrito,
      ...(jurisdiccion && { jurisdiccion }),
      instrucciones,
      ...(llenas.length > 0 && { datosPartes: Object.fromEntries(llenas.map((p) => [p.clave, p.valor])) }),
    };
  });
export type DatosRedaccion = z.input<typeof esquemaRedaccion>;

export const esquemaAnalisis = z
  .object({
    titulo: z.string().trim().max(MAXIMOS_IA.titulo, hasta(MAXIMOS_IA.titulo)),
    tipoDocumento: z.string(),
    contenido: z.string().trim().min(1, { error: () => t`Pega el texto del documento` }).max(MAXIMOS_IA.documento, hasta(MAXIMOS_IA.documento)),
  })
  .transform(({ titulo, tipoDocumento, contenido }): PedidoAnalisis => ({
    ...(titulo && { titulo }),
    ...(tipoDocumento && { tipoDocumento: tipoDocumento.toLowerCase() }),
    contenido,
  }));
export type DatosAnalisis = z.input<typeof esquemaAnalisis>;

/** El primer error de cada campo ("partes" junta los de sus filas). */
export function erroresDe(error: z.ZodError) {
  const errores: Record<string, string> = {};
  for (const issue of error.issues) {
    const campo = String(issue.path[0] ?? 'general');
    errores[campo] ??= issue.message;
  }
  return errores;
}

/** Datos de partes que se pueden sacar del caso, para no escribirlos de nuevo. */
export function partesDelCaso(caso: {
  cliente: { nombre: string } | null;
  responsable: { nombre: string };
  numeroJudicial: string | null;
}) {
  return [
    caso.cliente && { clave: 'cliente', valor: caso.cliente.nombre },
    { clave: 'abogado', valor: caso.responsable.nombre },
    caso.numeroJudicial && { clave: t`número de proceso`, valor: caso.numeroJudicial },
  ].filter((p): p is { clave: string; valor: string } => !!p);
}

/** Solo las fechas que el modelo dio como AAAA-MM-DD se pueden agendar sin adivinar. */
export const fechaAgendable = (fecha: string) =>
  /^\d{4}-\d{2}-\d{2}/.test(fecha) && !Number.isNaN(Date.parse(fecha.slice(0, 10)));
