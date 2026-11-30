import { formatoUsuario, USUARIOS_RESERVADOS } from './esquemas';
import { candidatosUsuario } from './sugerencias';

describe('candidatosUsuario (B33)', () => {
  it('arma @usuarios con nombre y primer apellido, sin tildes', () => {
    const candidatos = candidatosUsuario('Andrea Ruiz Mora');
    expect(candidatos.slice(0, 4)).toEqual([
      'andrea.ruiz',
      'andrearuiz',
      'aruiz',
      'ruiz.andrea',
    ]);
    expect(candidatosUsuario('José Núñez')[0]).toBe('jose.nunez');
    // Cuatro palabras: el primer apellido es la penúltima.
    expect(candidatosUsuario('Andrea Sofía Ruiz Mora')[0]).toBe('andrea.ruiz');
  });

  it('con una sola palabra usa variantes con sufijo', () => {
    expect(candidatosUsuario('Andrea').slice(0, 3)).toEqual([
      'andrea',
      'andrea.legal',
      'andrea_legal',
    ]);
  });

  it('todos cumplen el formato, no son reservados y no se repiten', () => {
    for (const nombre of [
      'Andrea Ruiz Mora',
      'Ña',
      'Admin',
      'Maximiliano Bartolomeo Hernández-Villavicencio Quintana',
      "O'Neil 3ro",
    ]) {
      const candidatos = candidatosUsuario(nombre);
      expect(new Set(candidatos).size).toBe(candidatos.length);
      for (const c of candidatos) {
        expect(formatoUsuario.parse(c)).toBe(c);
        expect(USUARIOS_RESERVADOS.has(c)).toBe(false);
      }
    }
  });

  it('siempre deja variantes con número como respaldo', () => {
    const candidatos = candidatosUsuario('Andrea Ruiz');
    expect(candidatos).toContain('andrea.ruiz1');
    expect(candidatos.length).toBeGreaterThan(30);
  });

  it('sin letras no sugiere nada', () => {
    expect(candidatosUsuario('123 !!')).toEqual([]);
  });
});
