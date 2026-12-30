import { PALABRA_ELIMINAR, VOCES, type AjustesApi, type ConsentimientosApi } from '@/features/cuenta/contrato';

import type { RespuestaTransporte } from './cliente';
import type { EmpresaApi } from './contrato';
import { registrarEstado } from './mock-guardado';

// "Ajustes" y "Privacidad y datos" en la API simulada, según
// docs/api/ajustes-privacidad-borrador-frontend.md. La usa mock.ts.

type Cuerpo = Record<string, unknown>;
type Persona = { id: string; correo: string };

export type HerramientasCuenta = {
  responder: (estado: number, cuerpo?: unknown) => RespuestaTransporte;
  fallar: (estado: number, codigo: string, mensaje: string, campos?: Record<string, string> | null) => RespuestaTransporte;
  empresasDe: (usuarioId: string) => EmpresaApi[];
  /** Otros Administradores activos de la empresa, sin contar a esta persona. */
  otrosAdministradores: (empresaId: string, usuarioId: string) => number;
  /** Borra la cuenta: sus datos, sus sesiones y sus membresías. */
  borrarPersona: (usuarioId: string) => void;
};

const AJUSTES_INICIALES: AjustesApi = {
  asistente: { voz: 'femenina', velocidad: 2, citarSiempre: true },
  notificaciones: { plazos: true, asignaciones: true, resumenDiario: false },
};
const CONSENTIMIENTOS_INICIALES: ConsentimientosApi = { iaConDocumentos: true, novedadesCorreo: false };

let ajustes = new Map<string, AjustesApi>();
let consentimientos = new Map<string, ConsentimientosApi>();

export function reiniciarCuenta() {
  ajustes = new Map();
  consentimientos = new Map();
}
registrarEstado('cuenta', () => ({ ajustes, consentimientos }), (e) => {
  ({ ajustes, consentimientos } = e);
});

/** El onboarding (5/5) ya preguntó por avisos de plazos y resumen diario: Ajustes arranca con eso. */
export function recordarAvisosOnboarding(usuarioId: string, avisos: { plazos?: unknown; resumenDiario?: unknown } | undefined) {
  const actual = ajustesDe(usuarioId);
  ajustes.set(usuarioId, {
    ...actual,
    notificaciones: {
      ...actual.notificaciones,
      ...(typeof avisos?.plazos === 'boolean' && { plazos: avisos.plazos }),
      ...(typeof avisos?.resumenDiario === 'boolean' && { resumenDiario: avisos.resumenDiario }),
    },
  });
}

export function olvidarCuenta(usuarioId: string) {
  ajustes.delete(usuarioId);
  consentimientos.delete(usuarioId);
}

const ajustesDe = (id: string) => ajustes.get(id) ?? structuredClone(AJUSTES_INICIALES);
export const consentimientosDe = (id: string) => consentimientos.get(id) ?? { ...CONSENTIMIENTOS_INICIALES };

/** Solo las claves conocidas y con el tipo correcto; si sobra o falla algo, devuelve el campo con el problema. */
function mezclar<T extends Record<string, unknown>>(
  actual: T,
  cambio: unknown,
  valido: (clave: keyof T, valor: unknown) => boolean,
) {
  if (cambio === undefined) return { valor: actual };
  if (typeof cambio !== 'object' || cambio === null) return { error: 'Formato inválido' };
  const nuevo = { ...actual };
  for (const [clave, valor] of Object.entries(cambio)) {
    if (!(clave in actual) || !valido(clave, valor)) return { error: `Valor inválido en ${clave}` };
    (nuevo as Record<string, unknown>)[clave] = valor;
  }
  return { valor: nuevo };
}

export function crearRutasCuenta(h: HerramientasCuenta) {
  const { responder, fallar } = h;
  const esBooleano = (_c: unknown, v: unknown) => typeof v === 'boolean';

  return {
    'GET /users/me/ajustes': (_c: Cuerpo, persona: Persona) => responder(200, ajustesDe(persona.id)),
    'PATCH /users/me/ajustes': (cuerpo: Cuerpo, persona: Persona) => {
      const actual = ajustesDe(persona.id);
      const asistente = mezclar(actual.asistente, cuerpo.asistente, (clave, v) => {
        if (clave === 'voz') return VOCES.some((voz) => voz.valor === v);
        if (clave === 'velocidad') return Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 4;
        return typeof v === 'boolean';
      });
      const notificaciones = mezclar(actual.notificaciones, cuerpo.notificaciones, esBooleano);
      const campos: Record<string, string> = {};
      if (asistente.error) campos.asistente = asistente.error;
      if (notificaciones.error) campos.notificaciones = notificaciones.error;
      if (asistente.error || notificaciones.error) return fallar(400, 'VALIDACION', 'Revisa los datos enviados.', campos);
      const nuevos = { asistente: asistente.valor!, notificaciones: notificaciones.valor! };
      ajustes.set(persona.id, nuevos);
      return responder(200, nuevos);
    },

    'GET /users/me/consentimientos': (_c: Cuerpo, persona: Persona) => responder(200, consentimientosDe(persona.id)),
    'PATCH /users/me/consentimientos': (cuerpo: Cuerpo, persona: Persona) => {
      const { id: _id, ...cambio } = cuerpo;
      const r = mezclar(consentimientosDe(persona.id), cambio, esBooleano);
      if (r.error) return fallar(400, 'VALIDACION', 'Revisa los datos enviados.', { consentimientos: r.error });
      consentimientos.set(persona.id, r.valor!);
      return responder(200, r.valor);
    },

    // El backend prepara el archivo aparte y manda el enlace al correo de la cuenta.
    'POST /users/me/exportar-datos': (_c: Cuerpo, persona: Persona) => responder(202, { correo: persona.correo }),

    // Eliminar la cuenta. No se deja ninguna empresa sin Administrador: primero
    // hay que pasar la administración a otra persona (Miembros → Cambiar rol).
    'DELETE /users/me': (cuerpo: Cuerpo, persona: Persona) => {
      if (cuerpo.confirmacion !== PALABRA_ELIMINAR) {
        return fallar(400, 'VALIDACION', 'Revisa los datos enviados.', {
          confirmacion: `Escribe ${PALABRA_ELIMINAR} para confirmar`,
        });
      }
      const sinOtroAdmin = h
        .empresasDe(persona.id)
        .filter((e) => e.tipo === 'empresa' && e.estadoMembresia === 'activa' && e.rol === 'Administrador')
        .filter((e) => h.otrosAdministradores(e.id, persona.id) === 0);
      if (sinOtroAdmin.length > 0) {
        const nombres = sinOtroAdmin.map((e) => e.nombre).join(', ');
        return fallar(
          409,
          'ULTIMO_ADMINISTRADOR',
          `Eres el único Administrador de ${nombres}. Pasa la administración a otra persona antes de eliminar tu cuenta.`,
        );
      }
      h.borrarPersona(persona.id);
      return responder(204);
    },
  };
}
