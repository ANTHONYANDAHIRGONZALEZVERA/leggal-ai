import type { EventoAuditoria } from '@/features/auditoria/contrato';
import { registrarEstado } from './mock-guardado';

// Lo que guarda la tabla `auditoria` en la API simulada. Va aparte de sus
// rutas (mock-auditoria.ts) para que mock-administracion pueda anotar sin que
// los dos archivos se importen entre sí.

type Nuevo = Pick<EventoAuditoria, 'accion' | 'entidad' | 'entidadId' | 'actor'> & Partial<EventoAuditoria>;

let filas = new Map<string, EventoAuditoria[]>();
let contador = 0;

const APP_ANDROID = { plataforma: 'android', cliente: 'app', navegador: null };
const CHROME = { plataforma: 'windows', cliente: 'navegador', navegador: 'Chrome 131' };

/** Agrega una fila a la bitácora de esa empresa. */
export function anotarAuditoria(empresaId: string, evento: Nuevo) {
  contador += 1;
  const fila: EventoAuditoria = {
    // Con ceros: a igual fecha se ordena por id, como en el backend.
    id: `aud-${String(contador).padStart(6, '0')}`,
    dispositivo: APP_ANDROID,
    detalle: {},
    ip: '190.152.10.4',
    creadoEn: new Date().toISOString(),
    ...evento,
  };
  filas.set(empresaId, [...(filas.get(empresaId) ?? []), fila]);
}

/** De la más nueva a la más antigua. */
export const bitacoraDe = (empresaId: string) =>
  [...(filas.get(empresaId) ?? [])].sort((a, b) => b.creadoEn.localeCompare(a.creadoEn) || b.id.localeCompare(a.id));

/** Semanas de actividad en ACCONS S.A.S., para tener qué ver y más de una página. */
export function reiniciarBitacora() {
  filas = new Map();
  contador = 0;
  const demo = { id: 'usr-demo', nombre: 'Usuario Demo' };
  const maria = { id: 'usr-mflopez', nombre: 'María Fernanda López' };
  const jorge = { id: 'usr-jsalazar', nombre: 'Jorge Salazar' };
  const haceHoras = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
  const anotar = (horas: number, evento: Nuevo) => anotarAuditoria('emp-accons', { creadoEn: haceHoras(horas), ...evento });

  anotar(24 * 60, {
    accion: 'empresa.crear',
    entidad: 'empresa',
    entidadId: 'emp-accons',
    actor: demo,
    detalle: { tipo: 'empresa' },
  });
  // Quien hizo este cambio ya no tiene cuenta: el servidor manda `actor: null`.
  anotar(24 * 58, {
    accion: 'empresa.actualizar',
    entidad: 'empresa',
    entidadId: 'emp-accons',
    actor: null,
    detalle: { antes: { razonSocial: 'ACCONS' }, despues: { razonSocial: 'ACCONS S.A.S.' } },
  });
  for (let i = 0; i < 28; i += 1) {
    anotar(24 * (50 - i), {
      accion: i % 2 ? 'invitacion.revocar' : 'invitacion.crear',
      entidad: 'invitacion',
      entidadId: `inv-${i}`,
      actor: demo,
      dispositivo: CHROME,
      detalle:
        i % 2 ? { usos: i % 4 } : { rolId: 'abogado', requiereAprobacion: true, usosMaximos: 5, venceEn: haceHoras(24 * (20 - i)) },
    });
  }
  anotar(24 * 9, {
    accion: 'invitacion.canjear',
    entidad: 'membresia',
    entidadId: 'mie-5',
    actor: jorge,
    detalle: { invitacionId: 'inv-26', rolId: 'contador', estado: 'en_espera' },
  });
  anotar(24 * 8, {
    accion: 'membresia.aprobar',
    entidad: 'membresia',
    entidadId: 'mie-5',
    actor: demo,
    detalle: { rolId: 'contador', rolSolicitadoId: 'contador', enLote: false },
  });
  anotar(24 * 5, {
    accion: 'rol.cambiar_permisos',
    entidad: 'rol',
    entidadId: 'contador',
    actor: maria,
    dispositivo: CHROME,
    detalle: { cambios: { clientes: { antes: 'ninguno', despues: 'ver' }, documentos: { antes: 'editar', despues: 'ver' } } },
  });
  anotar(26, {
    accion: 'membresia.cambiar_rol',
    entidad: 'membresia',
    entidadId: 'mie-4',
    actor: demo,
    detalle: { usuarioId: 'usr-dtorres', rolAnteriorId: 'solo_lectura', rolId: 'asistente_legal' },
  });
  anotar(0.2, {
    accion: 'membresia.suspender',
    entidad: 'membresia',
    entidadId: 'mie-5',
    actor: demo,
    dispositivo: CHROME,
    detalle: { usuarioId: 'usr-jsalazar', rolId: 'contador' },
  });
}
reiniciarBitacora();
registrarEstado('bitacora', () => ({ filas, contador }), (e) => {
  ({ filas, contador } = e);
});
