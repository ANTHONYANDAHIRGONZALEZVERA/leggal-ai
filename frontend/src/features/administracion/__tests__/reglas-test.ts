import { MODULOS, nivelesPermitidos, PERMISOS_BASE, resumenPermisos, ROLES } from '../catalogo';
import type { Miembro } from '../contrato';
import { contarMiembros, filtrarMiembros } from '../miembros';
import { haceCuanto, textoOrigen, textoPendientes } from '../solicitudes';

// Reglas de administración (F35-F37, F39) que no dependen de pantallas.
describe('Catálogo de permisos', () => {
  test('los roles base tienen los niveles de la tabla del backend (docs/api/permisos.md)', () => {
    // Columnas: Administrador, Abogado/a, Asistente legal, Contador/a, Solo lectura.
    const tabla: Record<string, string[]> = {
      casos: ['editar', 'editar', 'editar', 'ver', 'ver'],
      clientes: ['editar', 'editar', 'editar', 'ver', 'ver'],
      documentos: ['editar', 'editar', 'editar', 'ver', 'ver'],
      actividades: ['editar', 'editar', 'editar', 'ver', 'ver'],
      asistente_ia: ['editar', 'editar', 'editar', 'ninguno', 'ninguno'],
      aprobar_ia: ['editar', 'editar', 'ninguno', 'ninguno', 'ninguno'],
      administracion: ['editar', 'ninguno', 'ninguno', 'ninguno', 'ninguno'],
      auditoria: ['ver', 'ninguno', 'ninguno', 'ninguno', 'ninguno'],
    };
    for (const { clave } of MODULOS) {
      expect(ROLES.map((r) => PERMISOS_BASE[r.clave][clave])).toEqual(tabla[clave]);
    }
  });

  test('"Aprobar respuestas IA" queda bloqueado fuera de Administrador y Abogado/a', () => {
    expect(nivelesPermitidos('administrador', 'aprobar_ia')).toEqual(['ver', 'editar', 'ninguno']);
    expect(nivelesPermitidos('abogado', 'aprobar_ia')).toEqual(['ver', 'editar', 'ninguno']);
    for (const rol of ['asistente_legal', 'contador', 'solo_lectura', 'rol_propio']) {
      expect(nivelesPermitidos(rol, 'aprobar_ia')).toEqual(['ninguno']);
    }
  });

  test('el Administrador no baja de Editar en Administración y Auditoría no tiene Editar', () => {
    expect(nivelesPermitidos('administrador', 'administracion')).toEqual(['editar']);
    expect(nivelesPermitidos('abogado', 'administracion')).toEqual(['ver', 'editar', 'ninguno']);
    expect(nivelesPermitidos('administrador', 'auditoria')).toEqual(['ver', 'ninguno']);
  });

  test('"No tienes permiso" dice en palabras qué puede hacer y qué no', () => {
    const resumen = resumenPermisos(PERMISOS_BASE.asistente_legal);
    expect(resumen.find((p) => p.clave === 'casos')).toEqual({ clave: 'casos', texto: 'Ver y editar casos', puede: true });
    expect(resumen.find((p) => p.clave === 'asistente_ia')?.texto).toBe('Usar el asistente IA');
    expect(resumen.find((p) => p.clave === 'auditoria')).toEqual({ clave: 'auditoria', texto: 'Auditoría', puede: false });
    expect(resumenPermisos(PERMISOS_BASE.contador).find((p) => p.clave === 'documentos')?.texto).toBe('Ver documentos');
  });
});

const miembro = (nombre: string, nombreUsuario: string, clave: string): Miembro => ({
  id: nombreUsuario,
  nombre,
  nombreUsuario,
  correo: `${nombreUsuario}@accons.ec`,
  rol: { clave, nombre: clave },
  estado: 'activa',
  esYo: false,
});

describe('Buscar y filtrar miembros', () => {
  const equipo = [miembro('María Fernanda López', 'mflopez', 'abogado'), miembro('Carlos Andrade', 'candrade', 'abogado'), miembro('Daniela Torres', 'dtorres', 'asistente_legal')];

  test('busca por nombre sin importar tildes ni mayúsculas, o por @usuario', () => {
    expect(filtrarMiembros(equipo, 'lopez', null).map((m) => m.id)).toEqual(['mflopez']);
    expect(filtrarMiembros(equipo, 'MARÍA', null).map((m) => m.id)).toEqual(['mflopez']);
    expect(filtrarMiembros(equipo, '@cand', null).map((m) => m.id)).toEqual(['candrade']);
    expect(filtrarMiembros(equipo, '  ', null)).toHaveLength(3);
  });

  test('filtra por rol y combina con la búsqueda', () => {
    expect(filtrarMiembros(equipo, '', 'abogado').map((m) => m.id)).toEqual(['mflopez', 'candrade']);
    expect(filtrarMiembros(equipo, 'torres', 'abogado')).toEqual([]);
    expect(contarMiembros(1)).toBe('1 miembro');
    expect(contarMiembros(2)).toBe('2 miembros');
  });
});

describe('Solicitudes: textos', () => {
  const ahora = Date.parse('2026-11-28T12:00:00Z');
  const antes = (ms: number) => new Date(ahora - ms).toISOString();

  test('cuánto hace que llegó, como en el diseño', () => {
    expect(haceCuanto(antes(20_000), ahora)).toBe('Ahora');
    expect(haceCuanto(antes(5 * 60_000), ahora)).toBe('Hace 5 min');
    expect(haceCuanto(antes(60 * 60_000), ahora)).toBe('Hace 1 h');
    expect(haceCuanto(antes(30 * 3600_000), ahora)).toBe('Ayer');
    expect(haceCuanto(antes(72 * 3600_000), ahora)).toBe('Hace 3 días');
  });

  test('origen y pendientes', () => {
    expect(textoOrigen({ tipo: 'codigo', codigo: 'ACC-7K2' })).toBe('Código ACC-7K2');
    expect(textoOrigen({ tipo: 'dominio', dominio: 'accons.ec' })).toBe('Dominio @accons.ec');
    expect(textoPendientes(0)).toBe('Todo al día');
    expect(textoPendientes(1)).toBe('1 pendiente');
    expect(textoPendientes(3)).toBe('3 pendientes');
  });
});
