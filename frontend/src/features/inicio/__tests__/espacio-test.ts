import type { EmpresaApi } from '@/services/api/contrato';

import { espacioActivo, queHacerSinEmpresa } from '../espacio';

// Qué espacio muestra el encabezado del Inicio (F12).
const empresa = (id: string, cambios: Partial<EmpresaApi> = {}): EmpresaApi => ({
  id,
  nombre: id,
  tipo: 'empresa',
  rol: 'Abogado/a',
  estadoMembresia: 'activa',
  ...cambios,
});
const PERSONAL = empresa('esp-1', { nombre: 'Espacio personal', tipo: 'personal', rol: 'Administrador' });

describe('espacioActivo', () => {
  test('usa el de la sesión (empresaActivaId = tid del token)', () => {
    expect(espacioActivo({ empresaActivaId: 'emp-b', empresas: [empresa('emp-a'), empresa('emp-b')] })?.id).toBe('emp-b');
  });

  test('si el token no trae empresa, ninguno: el servidor respondería EMPRESA_NO_ELEGIDA (revisión de la #34)', () => {
    expect(espacioActivo({ empresaActivaId: null, empresas: [PERSONAL, empresa('emp-a')] })).toBeNull();
  });

  test('una solicitud en espera nunca es el espacio activo', () => {
    const pendiente = empresa('emp-a', { estadoMembresia: 'en_espera' });
    expect(espacioActivo({ empresaActivaId: 'emp-a', empresas: [pendiente, PERSONAL] })).toBeNull();
  });

  test('sin nada, ninguno', () => {
    expect(espacioActivo({ empresaActivaId: null, empresas: [] })).toBeNull();
  });
});

// Si el token no trae empresa, la app la resuelve sola (useEmpresaEnElToken).
describe('queHacerSinEmpresa', () => {
  test('con empresa en el token, nada', () => {
    expect(queHacerSinEmpresa({ empresaActivaId: 'emp-a', empresas: [empresa('emp-a')] })).toEqual({ accion: 'listo' });
  });

  test('una sola activa (también el espacio personal): entra a esa', () => {
    expect(queHacerSinEmpresa({ empresaActivaId: null, empresas: [empresa('emp-a'), empresa('emp-b', { estadoMembresia: 'en_espera' })] })).toEqual({
      accion: 'entrar',
      empresaId: 'emp-a',
    });
    expect(queHacerSinEmpresa({ empresaActivaId: null, empresas: [PERSONAL] })).toEqual({ accion: 'entrar', empresaId: 'esp-1' });
  });

  test('varias: que elija; ninguna: su espacio personal', () => {
    expect(queHacerSinEmpresa({ empresaActivaId: null, empresas: [empresa('emp-a'), PERSONAL] })).toEqual({ accion: 'elegir' });
    expect(queHacerSinEmpresa({ empresaActivaId: null, empresas: [empresa('emp-b', { estadoMembresia: 'en_espera' })] })).toEqual({ accion: 'crearPersonal' });
  });

  test('si la suspendieron en la del token, la trata como sin empresa', () => {
    expect(queHacerSinEmpresa({ empresaActivaId: 'emp-x', empresas: [empresa('emp-a')] })).toEqual({ accion: 'entrar', empresaId: 'emp-a' });
  });
});
