import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';

import { reaccionarAlAcceso, valeReintentar } from './acceso';
import { useSesion } from './sesion';

// Caché de datos del servidor (TanStack Query) para toda la app.
export function crearClienteConsultas() {
  const cliente: QueryClient = new QueryClient({
    // Los 403 de permisos se manejan igual en toda la app (F40, services/acceso.ts).
    // Una consulta o acción que ya los muestra por su cuenta lleva `meta: { accesoPropio: true }`.
    queryCache: new QueryCache({
      onError: (error, consulta) => {
        if (!consulta.meta?.accesoPropio) reaccionarAlAcceso(error, cliente, { esAccion: false });
      },
    }),
    mutationCache: new MutationCache({
      onError: (error, _variables, _contexto, accion) => {
        if (!accion.meta?.accesoPropio) reaccionarAlAcceso(error, cliente, { esAccion: true });
      },
    }),
    defaultOptions: {
      // Los datos se consideran frescos 5 minutos; si una consulta falla se
      // reintenta 2 veces, salvo un 4xx (sin permiso, no existe): repetirla
      // daría lo mismo y solo gasta datos y batería. Las acciones (login,
      // registro) no se reintentan solas: la persona decide si vuelve a enviar.
      // Sin red (services/conexion.ts) las consultas esperan y se reanudan al
      // volver la conexión. Las acciones no esperan: fallan enseguida con
      // "No hay conexión" para que la persona sepa qué pasó.
      queries: { staleTime: 5 * 60 * 1000, retry: valeReintentar },
      mutations: { retry: false, networkMode: 'always' },
    },
  });
  return cliente;
}

/**
 * Vacía la caché cuando cambia la persona: al cerrar sesión (a mano, por
 * vencerse o porque la revocaron) o al entrar con otra cuenta. Sin esto, la
 * cuenta siguiente en el mismo teléfono veía hasta 5 minutos los casos,
 * documentos y empresas de la anterior. Renovar el token de la misma persona
 * no la vacía. Devuelve cómo dejar de escuchar.
 */
export function vaciarAlCambiarDeCuenta(cliente: QueryClient) {
  let anterior = useSesion.getState().usuario?.id ?? null;
  return useSesion.subscribe(({ usuario }) => {
    const actual = usuario?.id ?? null;
    if (actual === anterior) return;
    if (anterior) cliente.clear();
    anterior = actual;
  });
}
