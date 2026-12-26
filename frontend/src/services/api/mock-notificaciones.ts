import type { Aviso, PaginaAvisos } from '@/features/notificaciones/contrato';

import type { RespuestaTransporte } from './cliente';
import { registrarEstado } from './mock-guardado';
import type { HerramientasTrabajo } from './mock-trabajo';

// Bandeja de notificaciones en la API simulada, según
// docs/api/notificaciones-bandeja-borrador-frontend.md. Cada aviso es de una
// persona dentro de una empresa: en otra empresa no se ve ni se cuenta.

type Cuerpo = Record<string, unknown>;

const PARAMETROS = ['tipos', 'limite', 'cursor'];

/** Clave persona + empresa: la misma persona tiene una bandeja por empresa. */
let bandejas = new Map<string, Aviso[]>();
let contador = 0;
const clave = (empresaId: string, usuarioId: string) => `${empresaId}|${usuarioId}`;

/** Lo que encuentra quien entra a ACCONS S.A.S. la primera vez (como en el diseño Notificaciones). */
function avisosDeEjemplo(): Aviso[] {
  const hace = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
  const aviso = (minutos: number, a: Omit<Aviso, 'id' | 'creadoEn' | 'leida'> & { leida?: boolean }): Aviso => {
    contador += 1;
    return { id: `avi-${String(contador).padStart(6, '0')}`, creadoEn: hace(minutos), leida: false, ...a };
  };
  const avisos = [
    aviso(10, {
      tipo: 'plazo',
      titulo: 'Plazo próximo a vencer',
      cuerpo: 'Contestar la demanda · Proceso 0142',
      enlace: { tipo: 'actividad', id: 'act-3' },
    }),
    aviso(60, {
      tipo: 'ia',
      titulo: 'La IA terminó el análisis',
      cuerpo: 'Demanda.pdf: datos extraídos, pendientes de revisión',
      enlace: { tipo: 'revision', id: null },
    }),
    aviso(120, {
      tipo: 'solicitud_nueva',
      titulo: 'Nueva solicitud de acceso',
      cuerpo: 'Andrea Ruiz quiere unirse a ACCONS S.A.S.',
      enlace: { tipo: 'solicitudes', id: null },
    }),
    aviso(60 * 26, {
      tipo: 'asignacion',
      titulo: 'Te asignaron una actividad',
      cuerpo: 'Audiencia preliminar · Proceso 0142',
      enlace: { tipo: 'actividad', id: 'act-2' },
      leida: true,
    }),
    aviso(60 * 27, {
      tipo: 'audiencia',
      titulo: 'Audiencia en 3 días',
      cuerpo: 'Recordatorio 3 días antes',
      enlace: { tipo: 'actividad', id: 'act-2' },
      leida: true,
    }),
    aviso(60 * 24 * 6, {
      tipo: 'documento',
      titulo: 'Documento nuevo en un caso',
      cuerpo: 'Contrato de trabajo.pdf · Proceso 0142',
      enlace: { tipo: 'documento', id: 'doc-2' },
      leida: true,
    }),
  ];
  // Un mes de avisos viejos, para tener más de una página.
  for (let i = 0; i < 30; i += 1)
    avisos.push(
      aviso(60 * 24 * (8 + i), {
        tipo: i % 3 ? 'plazo' : 'asignacion',
        titulo: i % 3 ? 'Plazo cumplido' : 'Te asignaron una actividad',
        cuerpo: `Actividad ${i + 1} · Proceso 0138`,
        enlace: null,
        leida: true,
      }),
    );
  return avisos;
}

/** De la más nueva a la más antigua. La primera vez en ACCONS trae los de ejemplo. */
function bandejaDe(empresaId: string, usuarioId: string) {
  const k = clave(empresaId, usuarioId);
  let lista = bandejas.get(k);
  if (!lista) {
    lista = empresaId === 'emp-accons' ? avisosDeEjemplo() : [];
    bandejas.set(k, lista);
  }
  return lista;
}

/** Para pruebas y para otras rutas simuladas: deja un aviso en la bandeja de esa persona. */
export function avisar(empresaId: string, usuarioId: string, aviso: Omit<Aviso, 'id' | 'creadoEn' | 'leida'>) {
  contador += 1;
  const nuevo: Aviso = { id: `avi-${String(contador).padStart(6, '0')}`, creadoEn: new Date().toISOString(), leida: false, ...aviso };
  bandejas.set(clave(empresaId, usuarioId), [nuevo, ...bandejaDe(empresaId, usuarioId)]);
  return nuevo;
}

export function reiniciarNotificaciones() {
  bandejas = new Map();
  contador = 0;
}
registrarEstado('notificaciones', () => ({ bandejas, contador }), (e) => {
  ({ bandejas, contador } = e);
});

const contarNoLeidas = (lista: Aviso[]) => lista.filter((a) => !a.leida).length;

export function crearRutasNotificaciones(h: HerramientasTrabajo) {
  /** Basta con ser miembro activo: los avisos son de la persona, no de un módulo. */
  function bandeja(persona: { id: string }, sid: string) {
    const empresaId = h.empresaDeSesion(sid);
    if (!empresaId) return h.fallar(403, 'EMPRESA_NO_ELEGIDA', 'Elige una empresa para continuar.');
    if (!h.empresasDe(persona.id).some((e) => e.id === empresaId && e.estadoMembresia === 'activa'))
      return h.fallar(403, 'SIN_ACCESO_EMPRESA', 'No tienes acceso a esta empresa.');
    return bandejaDe(empresaId, persona.id);
  }
  const fallo = (r: Aviso[] | RespuestaTransporte): r is RespuestaTransporte => !Array.isArray(r);

  return {
    'GET /notifications': (cuerpo: Cuerpo, persona: { id: string }, sid: string) => {
      const lista = bandeja(persona, sid);
      if (fallo(lista)) return lista;
      const avisos = lista;

      const campos: Record<string, string> = {};
      for (const k of Object.keys(cuerpo)) if (!PARAMETROS.includes(k)) campos[k] = 'Campo no permitido';
      const limite = cuerpo.limite === undefined ? 30 : Number(cuerpo.limite);
      if (!Number.isInteger(limite) || limite < 1 || limite > 100) campos.limite = 'De 1 a 100';
      const tipos = cuerpo.tipos === undefined ? null : String(cuerpo.tipos).split(',');
      if (tipos?.some((t) => !/^[a-z_]+$/.test(t))) campos.tipos = 'Tipo no válido';
      // El cursor es opaco para la app: aquí es el id del último aviso enviado.
      const corte = cuerpo.cursor === undefined ? -1 : avisos.findIndex((a) => `c.${a.id}` === cuerpo.cursor);
      if (cuerpo.cursor !== undefined && corte < 0) campos.cursor = 'Cursor no válido';
      if (Object.keys(campos).length) return h.fallar(400, 'VALIDACION', 'Revisa los datos enviados.', campos);

      const filas = avisos.slice(corte + 1).filter((a) => !tipos || tipos.includes(a.tipo));
      const pagina = filas.slice(0, limite);
      return h.responder(200, {
        avisos: pagina,
        siguiente: filas.length > limite ? `c.${pagina.at(-1)!.id}` : null,
        noLeidas: contarNoLeidas(avisos),
      } satisfies PaginaAvisos);
    },
    'GET /notifications/unread-count': (_: Cuerpo, persona: { id: string }, sid: string) => {
      const lista = bandeja(persona, sid);
      if (fallo(lista)) return lista;
      return h.responder(200, { noLeidas: contarNoLeidas(lista) });
    },
    // Idempotente. El id de otra persona o de otra empresa da 404, igual que uno que no existe.
    'POST /notifications/:id/read': ({ id }: Cuerpo, persona: { id: string }, sid: string) => {
      const lista = bandeja(persona, sid);
      if (fallo(lista)) return lista;
      const aviso = lista.find((a) => a.id === id);
      if (!aviso) return h.fallar(404, 'NO_ENCONTRADO', 'Ese aviso no existe.');
      aviso.leida = true;
      return h.responder(204);
    },
    'POST /notifications/read-all': (_: Cuerpo, persona: { id: string }, sid: string) => {
      const lista = bandeja(persona, sid);
      if (fallo(lista)) return lista;
      for (const a of lista) a.leida = true;
      return h.responder(204);
    },
  };
}
