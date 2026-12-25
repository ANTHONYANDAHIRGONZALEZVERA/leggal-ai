import { t } from '@lingui/core/macro';
import type { PuntoPermiso } from '@/components/pantalla-permiso';
import { colors, vivo } from '@/theme';

/** Para qué son las notificaciones, en la pantalla antes del aviso del sistema (diseño PermisoSistema). */
export const PUNTOS_NOTIFICACIONES: PuntoPermiso[] = vivo([
  {
    icono: 'reloj',
    get texto() { return t`Plazos y audiencias antes de que venzan`; },
    get fondo() { return colors.tonos.violeta.fondo; },
    get color() { return colors.acento; },
  },
  {
    icono: 'check',
    get texto() { return t`Cuando te aprueben en tu empresa`; },
    get fondo() { return colors.tonos.turquesa.fondo; },
    get color() { return colors.verdeAzuladoOscuro; },
  },
  {
    icono: 'escudo',
    get texto() { return t`Puedes desactivarlas en Ajustes`; },
    get fondo() { return colors.tonos.ambar.fondo; },
    get color() { return colors.tonos.ambar.color; },
  },
]);
