import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';

import { useHistorialAsistente } from '@/features/asistente/historial-local';

import { reaccionarAlAcceso, valeReintentar } from './acceso';
import { usePreferencias } from './preferencias';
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
 * Borra lo de la cuenta anterior cuando cambia la persona: al cerrar sesión (a
 * mano, por vencerse, porque la revocaron o al eliminar la cuenta) o al entrar
 * con otra cuenta. Es el único lugar que lo hace, para que ningún camino de
 * salida se lo salte (lo pidió Joel en la #73):
 * - la caché: la cuenta siguiente veía hasta 5 minutos los casos, documentos y
 *   empresas de la anterior;
 * - las búsquedas recientes: pueden tener nombres de clientes;
 * - los chats y borradores del asistente: solo viven en este teléfono.
 * Renovar el token de la misma persona no borra nada. Devuelve cómo dejar de escuchar.
 */
export function vaciarAlCambiarDeCuenta(cliente: QueryClient) {
  let anterior = useSesion.getState().usuario?.id ?? null;
  return useSesion.subscribe(({ usuario }) => {
    const actual = usuario?.id ?? null;
    if (actual === anterior) return;
    if (anterior) {
      cliente.clear();
      trasCargar(usePreferencias, () => usePreferencias.getState().olvidarBusquedas());
      trasCargar(useHistorialAsistente, () => useHistorialAsistente.getState().olvidarTodo());
    }
    anterior = actual;
  });
}

type ConArchivo = { persist: { hasHydrated: () => boolean; onFinishHydration: (alTerminar: () => void) => () => void } };

/**
 * Borra cuando el almacén ya leyó lo guardado en el teléfono. Si la sesión
 * vence justo al abrir la app, antes de que termine esa lectura, borrar
 * primero no serviría: la lectura llegaría después y traería de vuelta lo de
 * la cuenta anterior (lo notó Joel en la #73).
 */
function trasCargar(almacen: ConArchivo, borrar: () => void) {
  if (almacen.persist.hasHydrated()) {
    borrar();
    return;
  }
  const dejar = almacen.persist.onFinishHydration(() => {
    dejar();
    borrar();
  });
}
