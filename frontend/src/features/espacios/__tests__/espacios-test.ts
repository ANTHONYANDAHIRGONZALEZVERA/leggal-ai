import type { EmpresaApi } from '@/services/api/contrato';

import { descripcionEspacio, espaciosParaElegir, estadoEmpresa, inicialesEmpresa, misEmpresas } from '../espacios';

const empresa = (id: string, estadoMembresia: EmpresaApi['estadoMembresia'] = 'activa', rol = 'Abogado/a'): EmpresaApi => ({
  id,
  nombre: id,
  tipo: 'empresa',
  rol,
  estadoMembresia,
});
const PERSONAL: EmpresaApi = { id: 'personal', nombre: 'Espacio personal', tipo: 'personal', rol: 'Administrador', estadoMembresia: 'activa' };
const ids = (lista: EmpresaApi[]) => lista.map((e) => e.id);

// Espacios de trabajo (F38): qué se puede elegir y cómo se muestra.
describe('Espacios', () => {
  test('modo Personal: solo su espacio personal', () => {
    expect(ids(espaciosParaElegir([PERSONAL]))).toEqual(['personal']);
  });

  test('modo Empresa: sus empresas primero y el personal al final', () => {
    expect(ids(espaciosParaElegir([PERSONAL, empresa('accons'), empresa('andrade')]))).toEqual(['accons', 'andrade', 'personal']);
  });

  test('una solicitud pendiente no se puede elegir (todavía no entró), pero sí aparece en Mis empresas', () => {
    const espacios = [empresa('accons'), empresa('notaria', 'en_espera'), PERSONAL];

    expect(ids(espaciosParaElegir(espacios))).toEqual(['accons', 'personal']);
    expect(ids(misEmpresas(espacios))).toEqual(['accons', 'notaria', 'personal']);
  });

  test('estado en Mis empresas: en uso, activa o solicitud pendiente', () => {
    expect(estadoEmpresa(empresa('accons'), 'accons')).toBe('En uso');
    expect(estadoEmpresa(empresa('andrade'), 'accons')).toBe('Activa');
    expect(estadoEmpresa(empresa('notaria', 'en_espera'), 'accons')).toBe('Solicitud pendiente');
  });

  test('debajo del nombre: el rol, o "Solo tú · privado" en el personal', () => {
    expect(descripcionEspacio(empresa('accons', 'activa', 'Administrador'))).toBe('Administrador');
    expect(descripcionEspacio(PERSONAL)).toBe('Solo tú · privado');
  });

  test.each([
    ['ACCONS S.A.S.', 'AC'],
    ['Bufete Andrade & Asociados', 'BA'],
    ['Notaría Primera de Quito', 'NP'],
    ['Estudio Lex & Asociados', 'EL'],
    ['  Consultora   Jurídica Andina ', 'CJ'],
    ['', ''],
  ])('iniciales de "%s" → "%s" (sin sufijos legales ni conectores)', (nombre, esperadas) => {
    expect(inicialesEmpresa(nombre)).toBe(esperadas);
  });
});
