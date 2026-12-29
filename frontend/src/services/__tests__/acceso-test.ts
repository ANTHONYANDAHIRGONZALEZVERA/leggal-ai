import { router } from 'expo-router';

import { reaccionarAlAcceso, reiniciarAcceso, valeReintentar } from '../acceso';
import { ErrorApi } from '../api/errores';
import { useAvisos } from '../avisos';
import { crearClienteConsultas } from '../consultas';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const error403 = (codigo: string) => new ErrorApi(codigo, 403);

beforeEach(() => {
  jest.clearAllMocks();
  reiniciarAcceso();
  useAvisos.setState({ actual: null });
});

// Manejo global de los 403 (F40, docs/api/permisos.md).
describe('Reacción a los 403', () => {
  test('EMPRESA_NO_ELEGIDA lleva a "Elige tu espacio"', () => {
    reaccionarAlAcceso(error403('EMPRESA_NO_ELEGIDA'), crearClienteConsultas(), { esAccion: false });
    expect(router.push).toHaveBeenCalledWith('/espacios');
  });

  test('SIN_ACCESO_EMPRESA vuelve a pedir sus empresas, avisa y lleva a elegir otra', () => {
    const cliente = crearClienteConsultas();
    const invalidar = jest.spyOn(cliente, 'invalidateQueries');
    reaccionarAlAcceso(error403('SIN_ACCESO_EMPRESA'), cliente, { esAccion: false });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['yo'] });
    expect(useAvisos.getState().actual).toMatchObject({ tipo: 'error', mensaje: 'Ya no tienes acceso a ese espacio. Elige otro.' });
    expect(router.push).toHaveBeenCalledWith('/espacios');
  });

  test('SIN_PERMISO de una acción abre "No tienes permiso"; el de una consulta lo muestra la pantalla', () => {
    reaccionarAlAcceso(error403('SIN_PERMISO'), crearClienteConsultas(), { esAccion: false });
    expect(router.push).not.toHaveBeenCalled();
    reaccionarAlAcceso(error403('SIN_PERMISO'), crearClienteConsultas(), { esAccion: true });
    expect(router.push).toHaveBeenCalledWith('/sin-permiso');
  });

  test('USUARIO_INACTIVO avisa que la cuenta está suspendida', () => {
    reaccionarAlAcceso(error403('USUARIO_INACTIVO'), crearClienteConsultas(), { esAccion: false });
    expect(useAvisos.getState().actual?.mensaje).toMatch(/suspendida/);
    expect(router.push).not.toHaveBeenCalled();
  });

  test('si fallan varias peticiones a la vez, reacciona una sola vez; otros errores no hacen nada', () => {
    const cliente = crearClienteConsultas();
    reaccionarAlAcceso(error403('EMPRESA_NO_ELEGIDA'), cliente, { esAccion: false });
    reaccionarAlAcceso(error403('EMPRESA_NO_ELEGIDA'), cliente, { esAccion: false });
    expect(router.push).toHaveBeenCalledTimes(1);

    reiniciarAcceso();
    reaccionarAlAcceso(new ErrorApi('SIN_PERMISO', 401), cliente, { esAccion: true });
    reaccionarAlAcceso(new Error('otro'), cliente, { esAccion: true });
    expect(router.push).toHaveBeenCalledTimes(1);
  });

  test('un 4xx no se reintenta (daría lo mismo); la red o un 5xx sí, hasta 2 veces', () => {
    expect(valeReintentar(0, error403('SIN_PERMISO'))).toBe(false);
    expect(valeReintentar(0, new ErrorApi('NO_ENCONTRADO', 404))).toBe(false);
    expect(valeReintentar(0, new ErrorApi('ERROR_SERVIDOR', 500))).toBe(true);
    expect(valeReintentar(1, new ErrorApi('SIN_CONEXION', 0))).toBe(true);
    expect(valeReintentar(2, new ErrorApi('SIN_CONEXION', 0))).toBe(false);
  });
});
