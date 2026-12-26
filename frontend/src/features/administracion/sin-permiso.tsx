import { t } from '@lingui/core/macro';
import { useQuery } from '@tanstack/react-query';

import { PantallaSinPermiso } from '@/components/pantallas-estado';
import { useEspacioActivo } from '@/features/inicio/espacio';
import { avisar } from '@/services/avisos';

import { CLAVES, consultarMisPermisos } from './api';
import { resumenPermisos } from './catalogo';

/**
 * "No tienes permiso" con los datos de la persona: su rol en la empresa
 * activa y lo que sí puede hacer. La usan la ruta /sin-permiso (una acción
 * rechazada) y las pantallas cuya consulta devolvió SIN_PERMISO.
 */
export function SinPermiso({ onVolver }: { onVolver: () => void }) {
  const { espacio } = useEspacioActivo();
  const mios = useQuery({ queryKey: CLAVES.misPermisos, queryFn: consultarMisPermisos, staleTime: 30_000 });
  return (
    <PantallaSinPermiso
      empresa={espacio?.tipo === 'empresa' ? espacio.nombre : undefined}
      rol={mios.data?.rol.nombre}
      permisos={mios.data ? resumenPermisos(mios.data.permisos) : undefined}
      onSolicitar={() => avisar(t`Pedir acceso al administrador llega pronto`)}
      onVolver={onVolver}
    />
  );
}
