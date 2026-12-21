import { useQuery } from '@tanstack/react-query';

import { CLAVES_CUENTA, consultarConsentimientos } from './api';

/**
 * ¿La persona deja que la IA lea sus documentos? ("IA con mis documentos", en
 * Privacidad y datos). Es un consentimiento de la LOPDP: si no se sabe porque
 * la consulta falló, se trata como un no, para no mandar nada sin permiso.
 */
export function useIaConDocumentos() {
  const consulta = useQuery({
    queryKey: CLAVES_CUENTA.consentimientos,
    queryFn: consultarConsentimientos,
    staleTime: 30_000,
    meta: { accesoPropio: true },
  });
  const permitido = consulta.data?.iaConDocumentos ?? false;
  return {
    permitido,
    /** Ya se sabe que no se puede; mientras carga todavía no se avisa nada. */
    bloqueado: !permitido && !consulta.isPending,
    cargando: consulta.isPending,
    /** No se pudo comprobar: se ofrece reintentar en vez de ir a Privacidad. */
    fallo: consulta.isError && !consulta.data,
    comprobando: consulta.isFetching,
    reintentar: () => void consulta.refetch(),
  };
}

export type PermisoIaDocumentos = ReturnType<typeof useIaConDocumentos>;
