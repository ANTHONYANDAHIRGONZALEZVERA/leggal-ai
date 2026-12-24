import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { detectarDispositivo, type DispositivoDetectado } from './dispositivo';

/** Datos de la petición que se guardan en sesiones y auditoría. */
export interface ContextoPeticion {
  /** Se guarda en sesiones.dispositivo y en auditoria.detalle.dispositivo (jsonb). */
  dispositivo: DispositivoDetectado;
  /** Versión de la app (X-Version-App), o null si falta o no tiene forma 1.2.3. */
  versionApp: string | null;
  ip: string | null;
}

const VERSION_VALIDA = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

function primeraCabecera(valor: string | string[] | undefined): string {
  return (Array.isArray(valor) ? valor[0] : valor)?.trim() ?? '';
}

/**
 * Lee el dispositivo (User-Agent, Client Hints y X-Dispositivo como
 * respaldo), X-Version-App y la IP. Nunca rechaza la petición: según el
 * contrato, una cabecera que falta o viene mal solo se guarda como
 * desconocida o se ignora.
 *
 * La IP sale de req.ip. Detrás del proxy del VPS (B16) hay que activar
 * "trust proxy" para que sea la del teléfono y no la del proxy.
 */
export function extraerContexto(peticion: Request): ContextoPeticion {
  const version = primeraCabecera(peticion.headers['x-version-app']);
  return {
    dispositivo: detectarDispositivo(peticion.headers),
    versionApp: VERSION_VALIDA.test(version) ? version : null,
    ip: peticion.ip ?? null,
  };
}

/**
 * `detalle` de una fila de auditoría con el dispositivo adentro. Toda fila de
 * la bitácora lo lleva en la misma clave, así una consulta como
 * detalle->'dispositivo'->>'plataforma' sirve para cualquier acción.
 */
export const detalleConDispositivo = (
  contexto: ContextoPeticion,
  detalle: Record<string, unknown> = {},
) => ({ ...detalle, dispositivo: contexto.dispositivo });

/** Uso en un controlador: `@Contexto() contexto: ContextoPeticion`. */
export const Contexto = createParamDecorator(
  (_dato: unknown, ctx: ExecutionContext): ContextoPeticion =>
    extraerContexto(ctx.switchToHttp().getRequest<Request>()),
);
