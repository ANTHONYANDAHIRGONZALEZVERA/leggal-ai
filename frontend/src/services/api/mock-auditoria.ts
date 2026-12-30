import type { PaginaAuditoria } from '@/features/auditoria/contrato';

import { exigirPermiso, negado } from './mock-administracion';
import { bitacoraDe } from './mock-bitacora';
import type { HerramientasTrabajo } from './mock-trabajo';

// GET /audit en la API simulada, según docs/api/auditoria.md (B47).

type Cuerpo = Record<string, unknown>;

const PARAMETROS = ['accion', 'usuarioId', 'desde', 'hasta', 'plataforma', 'cliente', 'limite', 'cursor'];
const esFecha = (v: unknown) => typeof v === 'string' && /T.*(Z|[+-]\d{2}:\d{2})$/.test(v) && !Number.isNaN(Date.parse(v));

export function crearRutasAuditoria(h: HerramientasTrabajo) {
  return {
    'GET /audit': (cuerpo: Cuerpo, persona: { id: string }, sid: string) => {
      const g = exigirPermiso(h, persona, sid, 'auditoria', 'ver');
      if (negado(g)) return g;
      if (h.empresasDe(persona.id).find((e) => e.id === g.empresaId)?.tipo === 'personal')
        return h.fallar(403, 'ESPACIO_PERSONAL', 'Tu espacio personal no tiene equipo que administrar.');

      const { accion, usuarioId, desde, hasta, plataforma, cliente, cursor } = cuerpo;
      const limite = cuerpo.limite === undefined ? 50 : Number(cuerpo.limite);
      const campos: Record<string, string> = {};
      for (const clave of Object.keys(cuerpo)) if (!PARAMETROS.includes(clave)) campos[clave] = 'Campo no permitido';
      if (accion !== undefined && !/^[a-z_]+(\.([a-z_]+|\*))?$/.test(String(accion))) campos.accion = 'Acción no válida';
      if (desde !== undefined && !esFecha(desde)) campos.desde = 'Fecha y hora ISO 8601';
      if (hasta !== undefined && !esFecha(hasta)) campos.hasta = 'Fecha y hora ISO 8601';
      else if (hasta && desde && Date.parse(hasta as string) < Date.parse(desde as string))
        campos.hasta = 'La fecha final es anterior a la inicial';
      if (!Number.isInteger(limite) || limite < 1 || limite > 100) campos.limite = 'De 1 a 100';

      const todas = bitacoraDe(g.empresaId);
      // El cursor es opaco para la app: aquí es el id de la última fila enviada.
      const corte = cursor === undefined ? -1 : todas.findIndex((e) => `c.${e.id}` === cursor);
      if (cursor !== undefined && corte < 0) campos.cursor = 'Cursor no válido';
      if (Object.keys(campos).length) return h.fallar(400, 'VALIDACION', 'Revisa los datos enviados.', campos);

      const entidad = accion === undefined ? null : String(accion).replace(/\.\*$/, '');
      const filas = todas
        .slice(corte + 1)
        .filter(
          (e) =>
            (!entidad || (entidad.includes('.') ? e.accion === entidad : e.accion.startsWith(`${entidad}.`))) &&
            (!usuarioId || e.actor?.id === usuarioId) &&
            (!desde || Date.parse(e.creadoEn) >= Date.parse(desde as string)) &&
            (!hasta || Date.parse(e.creadoEn) <= Date.parse(hasta as string)) &&
            (!plataforma || e.dispositivo?.plataforma === plataforma) &&
            (!cliente || e.dispositivo?.cliente === cliente),
        );
      const eventos = filas.slice(0, limite);
      return h.responder(200, {
        eventos,
        siguiente: filas.length > limite ? `c.${eventos.at(-1)!.id}` : null,
      } satisfies PaginaAuditoria);
    },
  };
}
