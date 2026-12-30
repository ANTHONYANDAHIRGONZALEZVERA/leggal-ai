import { t } from '@lingui/core/macro';
import type { Href } from 'expo-router';

import type { NombreIcono } from '@/components/icono';
import { haceCuanto } from '@/features/administracion/solicitudes';
import { claveDia, hora } from '@/features/agenda/esquemas';
import { colors, vivo } from '@/theme';

import type { Aviso, EnlaceAviso } from './contrato';

export type Pestana = 'todas' | 'plazos' | 'equipo';

/** Las pestañas del diseño. Filtra el servidor con `tipos`; "Todas" no manda filtro. */
export const PESTANAS: { valor: Pestana; titulo: string; tipos?: string }[] = [
  { valor: 'todas', get titulo() { return t`Todas`; } },
  { valor: 'plazos', get titulo() { return t`Plazos`; }, tipos: 'plazo,audiencia' },
  { valor: 'equipo', get titulo() { return t`Equipo`; }, tipos: 'solicitud_nueva,solicitud_respuesta,asignacion' },
];

type Estilo = { icono: NombreIcono; tono: { fondo: string; color: string } };

/** Ícono y color de cada tipo, como en el diseño. Uno que la app no conoce lleva la campana. */
const ESTILOS = vivo({
  plazo: { icono: 'reloj', tono: colors.tonos.ambar },
  audiencia: { icono: 'reloj', tono: colors.tonos.ambar },
  ia: { icono: 'chispa', tono: colors.tonos.violeta },
  solicitud_nueva: { icono: 'personas', tono: colors.tonos.turquesa },
  solicitud_respuesta: { icono: 'personas', tono: colors.tonos.turquesa },
  asignacion: { icono: 'calendario', tono: colors.tonos.azul },
  documento: { icono: 'documento', tono: colors.tonos.azul },
} satisfies Record<string, Estilo>);
const NEUTRO = vivo({ icono: 'campana', tono: { get fondo() { return colors.superficieSuave; }, get color() { return colors.etiqueta; } } } satisfies Estilo);

export const estiloAviso = (tipo: string): Estilo => (ESTILOS as Record<string, Estilo>)[tipo] ?? NEUTRO;

/** Adónde lleva el aviso. null si no lleva a ningún lado (o el enlace viene incompleto). */
export function destinoAviso(enlace: EnlaceAviso | null): Href | null {
  if (!enlace) return null;
  switch (enlace.tipo) {
    case 'solicitudes':
      return '/solicitudes';
    case 'revision':
      return '/revision';
    case 'actividad':
      return enlace.id ? { pathname: '/actividad/[id]', params: { id: enlace.id } } : null;
    case 'documento':
      return enlace.id ? { pathname: '/documento/[id]', params: { id: enlace.id } } : null;
    case 'caso':
      return enlace.id ? { pathname: '/caso/[id]', params: { id: enlace.id } } : null;
    case 'cliente':
      return enlace.id ? { pathname: '/cliente/[id]', params: { id: enlace.id } } : null;
    default:
      return null;
  }
}

/** Hoy: "Hace 10 min". Otro día ya va en el título de la sección, así que solo la hora. */
export const cuandoAviso = (aviso: Aviso, ahora = new Date()) =>
  claveDia(aviso.creadoEn) === claveDia(ahora) ? haceCuanto(aviso.creadoEn, ahora.getTime()) : hora(aviso.creadoEn);

/** "3 sin leer" para el lector de pantalla de la campana; más de 99 se ve como "99+". */
export const textoNoLeidas = (n: number) => (n > 99 ? '99+' : String(n));
