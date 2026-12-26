// Bandeja de notificaciones. Propuesta del frontend mientras el backend no
// tenga estas rutas: docs/api/notificaciones-bandeja-borrador-frontend.md.

export const RUTA_NOTIFICACIONES = '/notifications';

/** Qué pasó. El backend puede sumar otros: la app los muestra con el ícono neutro. */
export type TipoAviso = 'plazo' | 'audiencia' | 'ia' | 'solicitud_nueva' | 'solicitud_respuesta' | 'asignacion' | (string & {});

/** Adónde lleva el aviso al tocarlo. Solo tipo e id: el detalle se pide con la sesión. */
export type EnlaceAviso = { tipo: 'actividad' | 'documento' | 'caso' | 'cliente' | 'solicitudes' | 'revision'; id: string | null };

export type Aviso = {
  id: string;
  tipo: TipoAviso;
  titulo: string;
  cuerpo: string;
  enlace: EnlaceAviso | null;
  leida: boolean;
  creadoEn: string;
};

/** `noLeidas` cuenta todas las de la persona en esta empresa, sin filtros. */
export type PaginaAvisos = { avisos: Aviso[]; siguiente: string | null; noLeidas: number };

export type FiltroAvisos = { tipos?: string };

/** Páginas cortas: en un celular lento, 50 filas de golpe se sienten. */
export const AVISOS_POR_PAGINA = 30;
