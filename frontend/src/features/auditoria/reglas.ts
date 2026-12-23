import { MODULOS, type Nivel } from '@/features/administracion/catalogo';
import type { Miembro, RolConPermisos } from '@/features/administracion/contrato';
import { claveDia, fechaLarga, hora, inicioDelDia } from '@/features/agenda/esquemas';
import { fechaCorta } from '@/features/casos/esquemas';

import type { EventoAuditoria } from './contrato';
import { colors } from '@/theme';

export const TIPOS_EVENTO: { titulo: string; accion?: string }[] = [
  { titulo: 'Todo' },
  { titulo: 'Miembros', accion: 'membresia' },
  { titulo: 'Códigos', accion: 'invitacion' },
  { titulo: 'Permisos', accion: 'rol' },
  { titulo: 'Empresa', accion: 'empresa' },
];

/** `dias`: cuántos días de calendario entran, contando hoy. */
export const PERIODOS: { titulo: string; dias?: number }[] = [
  { titulo: 'Cualquier fecha' },
  { titulo: 'Hoy', dias: 1 },
  { titulo: 'Últimos 7 días', dias: 7 },
  { titulo: 'Últimos 30 días', dias: 30 },
];

/** Desde la medianoche del teléfono: "Hoy" es el día de la persona, no 24 horas. */
export function desdeDe(dias: number | undefined, ahora = new Date()) {
  if (dias === undefined) return undefined;
  const d = inicioDelDia(ahora);
  d.setDate(d.getDate() - (dias - 1));
  return d.toISOString();
}

const texto = (valor: unknown) => (typeof valor === 'string' && valor.trim() ? valor : null);

/**
 * Nombres por id. La bitácora solo trae ids de las personas afectadas, así
 * que salen de "Miembros" (si su rol lo deja ver) y de los propios eventos:
 * quien hizo algo trae su nombre, y al canjear un código la membresía es suya.
 * Así también se reconoce a quien ya no está en la empresa.
 */
export function crearNombres(eventos: EventoAuditoria[], miembros: Miembro[] = [], roles: RolConPermisos[] = []) {
  const personas = new Map<string, string>();
  for (const e of eventos) {
    if (!e.actor) continue;
    personas.set(e.actor.id, e.actor.nombre);
    if (e.accion === 'invitacion.canjear' && e.entidadId) personas.set(e.entidadId, e.actor.nombre);
  }
  for (const m of miembros) personas.set(m.id, m.nombre);
  const nombresRol = new Map(roles.map((r) => [r.clave, r.nombre]));
  return {
    persona: (e: EventoAuditoria) => personas.get(e.entidadId ?? '') ?? personas.get(texto(e.detalle.usuarioId) ?? '') ?? null,
    rol: (id: unknown) => nombresRol.get(texto(id) ?? '') ?? null,
  };
}
export type Nombres = ReturnType<typeof crearNombres>;

/** Colores de cada verbo, como en el diseño Auditoria. */
const TONOS = {
  crear: { get fondo() { return colors.tonos.turquesa.fondo; }, get texto() { return colors.exito; } },
  editar: { get fondo() { return colors.tonos.azul.fondo; }, get texto() { return colors.tonos.azul.color; } },
  aprobar: { get fondo() { return colors.tonos.violeta.fondo; }, get texto() { return colors.tonos.violeta.fuerte; } },
  quitar: { get fondo() { return colors.tonos.rosa.fondo; }, get texto() { return colors.tonos.rosa.fuerte; } },
  neutro: { get fondo() { return colors.superficieSuave; }, get texto() { return colors.etiqueta; } },
};

type Descripcion = { verbo: string; objeto: string; tono: { fondo: string; texto: string } };

/** "aprobó · a Sofía Herrera". Una acción que la app no conoce igual se lee. */
export function describir(e: EventoAuditoria, nombres: Nombres): Descripcion {
  const quien = nombres.persona(e) ?? 'un miembro';
  switch (e.accion) {
    case 'membresia.aprobar':
      return { verbo: 'aprobó', objeto: `a ${quien}`, tono: TONOS.aprobar };
    case 'membresia.rechazar':
      return { verbo: 'rechazó', objeto: `a ${nombres.persona(e) ?? 'una persona'}`, tono: TONOS.quitar };
    case 'membresia.cambiar_rol':
      return { verbo: 'cambió el rol', objeto: `de ${quien}`, tono: TONOS.editar };
    case 'membresia.suspender':
      return { verbo: 'suspendió', objeto: `a ${quien}`, tono: TONOS.quitar };
    case 'membresia.reactivar':
      return { verbo: 'reactivó', objeto: `a ${quien}`, tono: TONOS.crear };
    case 'membresia.quitar':
      return { verbo: 'quitó', objeto: `a ${quien}`, tono: TONOS.quitar };
    case 'invitacion.crear':
      return { verbo: 'creó', objeto: 'un código de invitación', tono: TONOS.crear };
    case 'invitacion.revocar':
      return { verbo: 'revocó', objeto: 'un código de invitación', tono: TONOS.quitar };
    case 'invitacion.canjear':
      return { verbo: 'usó', objeto: 'un código de invitación', tono: TONOS.neutro };
    case 'empresa.crear':
      return { verbo: 'creó', objeto: 'la empresa', tono: TONOS.crear };
    case 'empresa.actualizar':
      return { verbo: 'editó', objeto: 'los datos de la empresa', tono: TONOS.editar };
    case 'rol.cambiar_permisos': {
      const rol = nombres.rol(e.entidadId);
      return { verbo: 'cambió permisos', objeto: rol ? `de ${rol}` : 'de un rol', tono: TONOS.editar };
    }
    default:
      return { verbo: 'registró', objeto: e.accion.replace(/[._]/g, ' '), tono: TONOS.neutro };
  }
}

export const nombreActor = (e: EventoAuditoria) => e.actor?.nombre ?? 'Cuenta eliminada';

const PLATAFORMAS: Record<string, string> = {
  android: 'Android',
  ios: 'iPhone',
  windows: 'Windows',
  macos: 'Mac',
  linux: 'Linux',
  chromeos: 'ChromeOS',
};

/** "App en Android", "Chrome 131 en Windows"; sin datos, "Dispositivo desconocido". */
export function textoDispositivo({ dispositivo: d }: EventoAuditoria) {
  const donde = PLATAFORMAS[d?.plataforma ?? ''];
  const con = d?.cliente === 'app' ? 'App' : (texto(d?.navegador) ?? (d?.cliente === 'navegador' ? 'Navegador' : null));
  if (con && donde) return `${con} en ${donde}`;
  return con ?? donde ?? 'Dispositivo desconocido';
}

const NIVELES: Record<Nivel, string> = { ninguno: 'Ninguno', ver: 'Ver', editar: 'Editar' };
const nivel = (n: unknown) => NIVELES[n as Nivel] ?? '—';
const CAMPOS_EMPRESA: Record<string, string> = { razonSocial: 'Razón social', ruc: 'RUC' };
const objeto = (v: unknown) => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {});

export type Dato = { titulo: string; valor: string };

/** Lo que cambió, para la hoja de detalle. Nunca muestra un id: si no hay nombre, no va. */
export function datosDelCambio(e: EventoAuditoria, nombres: Nombres): Dato[] {
  const d = e.detalle;
  const datos: Dato[] = [];
  const dato = (titulo: string, valor: string | null) => {
    if (valor) datos.push({ titulo, valor });
  };

  switch (e.accion) {
    case 'membresia.cambiar_rol':
      dato('Rol anterior', nombres.rol(d.rolAnteriorId));
      dato('Rol nuevo', nombres.rol(d.rolId));
      break;
    case 'membresia.aprobar':
      dato('Entró como', nombres.rol(d.rolId));
      if (d.rolSolicitadoId !== d.rolId) dato('Había pedido', nombres.rol(d.rolSolicitadoId));
      if (d.enLote === true) dato('Cómo', 'Con "Aprobar todas"');
      break;
    case 'membresia.suspender':
    case 'membresia.reactivar':
    case 'membresia.quitar':
      dato('Rol', nombres.rol(d.rolId));
      break;
    case 'invitacion.crear':
      dato('Entran como', nombres.rol(d.rolId));
      dato('Aprobación', d.requiereAprobacion === false ? 'Entran directo' : 'Un administrador aprueba');
      dato('Usos', typeof d.usosMaximos === 'number' ? `Hasta ${d.usosMaximos}` : 'Sin límite');
      dato('Vence', texto(d.venceEn) ? fechaCorta(d.venceEn as string) : 'No vence');
      break;
    case 'invitacion.revocar':
      dato('Usos hasta ese momento', typeof d.usos === 'number' ? String(d.usos) : null);
      break;
    case 'invitacion.canjear':
      dato('Pidió entrar como', nombres.rol(d.rolId));
      dato('Resultado', d.estado === 'activa' ? 'Entró directo' : 'Quedó en espera de aprobación');
      break;
    case 'empresa.actualizar':
      for (const [campo, titulo] of Object.entries(CAMPOS_EMPRESA)) {
        const despues = texto(objeto(d.despues)[campo]);
        if (despues) dato(titulo, `${texto(objeto(d.antes)[campo]) ?? 'Sin registrar'} → ${despues}`);
      }
      break;
    case 'rol.cambiar_permisos':
      for (const { clave, nombre } of MODULOS) {
        const cambio = objeto(objeto(d.cambios)[clave]);
        if (cambio.despues) dato(nombre, `${nivel(cambio.antes)} → ${nivel(cambio.despues)}`);
      }
      break;
  }
  return datos;
}

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** "Hoy", "Ayer", "Lunes 14 de diciembre"; de otro año, también el año. */
export function tituloDia(fecha: string, ahora = new Date()) {
  const ayer = new Date(ahora);
  ayer.setDate(ahora.getDate() - 1);
  if (claveDia(fecha) === claveDia(ahora)) return 'Hoy';
  if (claveDia(fecha) === claveDia(ayer)) return 'Ayer';
  const anio = new Date(fecha).getFullYear();
  return mayuscula(fechaLarga(fecha)) + (anio === ahora.getFullYear() ? '' : ` de ${anio}`);
}

/** Por día, en el orden en que llegan del servidor (lo más nuevo primero). */
export function agruparPorDia(eventos: EventoAuditoria[], ahora = new Date()) {
  const dias: { clave: string; title: string; data: EventoAuditoria[] }[] = [];
  for (const e of eventos) {
    const clave = claveDia(e.creadoEn);
    const ultimo = dias.at(-1);
    if (ultimo?.clave === clave) ultimo.data.push(e);
    else dias.push({ clave, title: tituloDia(e.creadoEn, ahora), data: [e] });
  }
  return dias;
}

export const cuandoFue = (e: EventoAuditoria) => `${tituloDia(e.creadoEn)}, ${hora(e.creadoEn)}`;
