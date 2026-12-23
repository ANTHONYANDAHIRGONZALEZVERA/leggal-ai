import { quitarAcentos } from '@/utils/texto';

import type { Miembro } from './contrato';

/** Filtros de "Miembros y roles", en el orden del diseño (más Solo lectura). */
export const FILTROS_ROL = [
  { titulo: 'Todos', clave: null },
  { titulo: 'Administradores', clave: 'administrador' },
  { titulo: 'Abogados', clave: 'abogado' },
  { titulo: 'Asistentes', clave: 'asistente_legal' },
  { titulo: 'Contadores', clave: 'contador' },
  { titulo: 'Solo lectura', clave: 'solo_lectura' },
] as const;

const normal = (texto: string) => quitarAcentos(texto).toLowerCase().trim();

/**
 * Busca por nombre o @usuario (sin importar tildes ni mayúsculas) y filtra
 * por rol. Se hace en el teléfono sobre la lista ya cargada: así escribir no
 * manda una petición por letra.
 */
export function filtrarMiembros(miembros: Miembro[], busqueda: string, rol: string | null) {
  const q = normal(busqueda.replace(/^@/, ''));
  return miembros.filter(
    (m) => (rol === null || m.rol.clave === rol) && (!q || normal(m.nombre).includes(q) || normal(m.nombreUsuario ?? '').includes(q)),
  );
}

export const contarMiembros = (n: number) => `${n} ${n === 1 ? 'miembro' : 'miembros'}`;
