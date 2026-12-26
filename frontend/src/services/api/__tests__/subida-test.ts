import { crearClienteApi, type Transporte } from '../cliente';
import { transporteConArchivo, urlDeFoto } from '../subida';

const ARCHIVO = { campo: 'foto', uri: 'file:///cache/lista.jpg', nombre: 'foto.jpg', tipo: 'image/jpeg' };

describe('Subir un archivo', () => {
  test('el cliente lo pasa aparte, con el token y sin cuerpo ni Content-Type JSON', async () => {
    const transporte = jest.fn<ReturnType<Transporte>, Parameters<Transporte>>(async () => ({ ok: true, status: 200, text: async () => '{}' }));
    const api = crearClienteApi({
      urlBase: 'https://api.leggal.ai',
      transporte,
      obtenerTokens: () => ({ acceso: 'token', renovacion: 'r' }),
      guardarSesion: jest.fn(),
      alExpirarSesion: jest.fn(),
      limiteMs: 1000,
    });

    await api.peticion('/users/me/avatar', { metodo: 'POST', archivo: ARCHIVO });

    const [url, init] = transporte.mock.calls[0];
    expect(url).toBe('https://api.leggal.ai/users/me/avatar');
    expect(init.archivo).toEqual(ARCHIVO);
    expect(init.body).toBeUndefined();
    expect(init.headers).toMatchObject({ Authorization: 'Bearer token' });
    expect(init.headers['Content-Type']).toBeUndefined();
  });

  test('el transporte real arma un FormData con el campo del contrato y deja que fetch ponga el Content-Type', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
    const agregar = jest.spyOn(FormData.prototype, 'append');

    await transporteConArchivo('https://api/users/me/avatar', { method: 'POST', headers: { Authorization: 'Bearer t' }, archivo: ARCHIVO });

    expect(agregar).toHaveBeenCalledWith('foto', { uri: ARCHIVO.uri, name: 'foto.jpg', type: 'image/jpeg' });
    const init = fetch.mock.calls[0][1]!;
    expect(init.body).toBeInstanceOf(FormData);
    expect(init.headers).toEqual({ Authorization: 'Bearer t' });
    fetch.mockRestore();
    agregar.mockRestore();
  });
});

describe('Dirección de la foto', () => {
  test('relativa (almacenamiento local) se cuelga del dominio de la API; absoluta o local, tal cual', () => {
    expect(urlDeFoto('/archivos/avatares/u/a.jpg', 'https://api.leggal.ai/v1')).toBe('https://api.leggal.ai/archivos/avatares/u/a.jpg');
    expect(urlDeFoto('archivos/a.jpg', 'http://192.168.1.5:3000')).toBe('http://192.168.1.5:3000/archivos/a.jpg');
    expect(urlDeFoto('https://r2.leggal.ai/a.jpg', 'https://api.leggal.ai')).toBe('https://r2.leggal.ai/a.jpg');
    expect(urlDeFoto('file:///cache/lista.jpg', '')).toBe('file:///cache/lista.jpg');
    expect(urlDeFoto(null, 'https://api.leggal.ai')).toBeNull();
    expect(urlDeFoto(undefined, 'https://api.leggal.ai')).toBeNull();
  });
});
