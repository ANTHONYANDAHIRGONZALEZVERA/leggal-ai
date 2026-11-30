import { formatoUsuario, USUARIOS_RESERVADOS } from './esquemas';

/** Palabras del nombre visible, sin tildes ni signos, en minúsculas. */
function palabras(nombre: string): string[] {
  return nombre
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * B33: @usuarios armados con el nombre visible, del más natural al menos.
 * Todos cumplen el formato y ninguno es reservado; falta quitar los tomados
 * (eso lo hace el servicio contra la base). Al final van variantes con número
 * para que siempre queden opciones aunque las primeras estén ocupadas.
 */
export function candidatosUsuario(nombre: string): string[] {
  const lista = palabras(nombre);
  if (lista.length === 0) {
    return [];
  }
  const n = lista[0];
  // En Ecuador el nombre completo suele ser "nombre(s) apellido apellido": con
  // tres palabras o más, el primer apellido es la penúltima.
  const a =
    lista.length >= 3
      ? lista[lista.length - 2]
      : lista.length === 2
        ? lista[1]
        : '';
  const base = a
    ? [
        `${n}.${a}`,
        `${n}${a}`,
        `${n[0]}${a}`,
        `${a}.${n}`,
        `${n}_${a}`,
        `${n}.${a[0]}`,
        `${n[0]}${a}.legal`,
        `${n}.${a}.legal`,
      ]
    : [n, `${n}.legal`, `${n}_legal`, `${n}.abogado`, `${n}.juridico`];
  const conNumero = Array.from(
    { length: 30 },
    (_, i) => `${base[0].slice(0, 27)}${i + 1}`,
  );

  const validos = [...base, ...conNumero]
    .map((c) => c.slice(0, 30))
    .filter((c) => {
      const resultado = formatoUsuario.safeParse(c);
      return (
        resultado.success && resultado.data === c && !USUARIOS_RESERVADOS.has(c)
      );
    });
  return [...new Set(validos)];
}
