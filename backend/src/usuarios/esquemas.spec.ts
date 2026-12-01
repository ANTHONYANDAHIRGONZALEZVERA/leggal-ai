import { esquemaOnboarding } from './esquemas';

const valido = {
  nombreVisible: ' Andrea Ruiz ',
  nombreUsuario: '@Andréa.R ',
  perfilProfesional: {
    rol: 'abogado',
    materias: ['penal', 'laboral', 'penal'],
    matricula: '17-2015-123a',
  },
  modo: 'personal',
  preferencias: {
    usos: ['redactar_escritos', 'resumir_documentos', 'redactar_escritos'],
    canal: 'ambos',
    notificaciones: { plazos: true, resumenDiario: false },
  },
};

const con = (cambio: (d: typeof valido) => unknown) =>
  esquemaOnboarding.safeParse(cambio(structuredClone(valido)));

describe('PATCH /users/me/onboarding: esquema', () => {
  it('normaliza como la app: @usuario, orden sin repetidos y matrícula en mayúsculas', () => {
    expect(esquemaOnboarding.parse(valido)).toEqual({
      nombreVisible: 'Andrea Ruiz',
      nombreUsuario: 'andrea.r',
      perfilProfesional: {
        rol: 'abogado',
        materias: ['laboral', 'penal'],
        matricula: '17-2015-123A',
      },
      modo: 'personal',
      preferencias: {
        usos: ['resumir_documentos', 'redactar_escritos'],
        canal: 'ambos',
        notificaciones: { plazos: true, resumenDiario: false },
      },
    });
  });

  it('la matrícula solo se guarda para abogados (otro rol no se bloquea por ella)', () => {
    const resultado = con((d) => ({
      ...d,
      perfilProfesional: { rol: 'estudiante', materias: [], matricula: '???' },
    }));
    expect(
      resultado.success && resultado.data.perfilProfesional.matricula,
    ).toBeNull();
  });

  it('abogado sin matrícula: es opcional', () => {
    const resultado = con((d) => ({
      ...d,
      perfilProfesional: { rol: 'abogado', materias: [], matricula: null },
    }));
    expect(
      resultado.success && resultado.data.perfilProfesional.matricula,
    ).toBeNull();
  });

  it.each([
    [
      'matrícula sin números',
      (d: typeof valido) => ({
        ...d,
        perfilProfesional: { ...d.perfilProfesional, matricula: 'ABC' },
      }),
      'perfilProfesional.matricula',
    ],
    [
      '@usuario reservado',
      (d: typeof valido) => ({ ...d, nombreUsuario: 'Admin' }),
      'nombreUsuario',
    ],
    [
      '@usuario que empieza con número',
      (d: typeof valido) => ({ ...d, nombreUsuario: '1andrea' }),
      'nombreUsuario',
    ],
    [
      '@usuario con dos símbolos seguidos',
      (d: typeof valido) => ({ ...d, nombreUsuario: 'andrea..r' }),
      'nombreUsuario',
    ],
    [
      'sin usos',
      (d: typeof valido) => ({
        ...d,
        preferencias: { ...d.preferencias, usos: [] },
      }),
      'preferencias.usos',
    ],
    [
      'rol desconocido',
      (d: typeof valido) => ({
        ...d,
        perfilProfesional: { ...d.perfilProfesional, rol: 'juez' },
      }),
      'perfilProfesional.rol',
    ],
    [
      'campo de más',
      (d: typeof valido) => ({ ...d, tenantId: 'x' }),
      undefined,
    ],
  ])('rechaza: %s', (_caso, cambio, ruta) => {
    const resultado = con(cambio);
    expect(resultado.success).toBe(false);
    if (ruta && !resultado.success) {
      expect(resultado.error.issues.map((i) => i.path.join('.'))).toContain(
        ruta,
      );
    }
  });
});
