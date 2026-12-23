import type { PuntoPermiso } from '@/components/pantalla-permiso';
import { colors } from '@/theme';

/** Para qué son las notificaciones, en la pantalla antes del aviso del sistema (diseño PermisoSistema). */
export const PUNTOS_NOTIFICACIONES: PuntoPermiso[] = [
  { icono: 'reloj', texto: 'Plazos y audiencias antes de que venzan', get fondo() { return colors.tonos.violeta.fondo; }, get color() { return colors.acento; } },
  { icono: 'check', texto: 'Cuando te aprueben en tu empresa', get fondo() { return colors.tonos.turquesa.fondo; }, get color() { return colors.verdeAzuladoOscuro; } },
  { icono: 'escudo', texto: 'Puedes desactivarlas en Ajustes', get fondo() { return colors.tonos.ambar.fondo; }, get color() { return colors.tonos.ambar.color; } },
];
