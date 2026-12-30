import { t } from '@lingui/core/macro';
import { quitarAcentos } from '@/utils/texto';

import type { Miembro } from './contrato';

/** Filtros de "Miembros y roles", en el orden del diseño (más Solo lectura). */
export const FILTROS_ROL = [
  { get titulo() { return t`Todos`; }, clave: null },
  { get titulo() { return t`Administradores`; }, clave: 'administrador' },
  { get titulo() { return t`Abogados`; }, clave: 'abogado' },
  { get titulo() { return t`Asistentes`; }, clave: 'asistente_legal' },
  { get titulo() { return t`Contadores`; }, clave: 'contador' },
  { get titulo() { return t`Solo lectura`; }, clave: 'solo_lectura' },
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
