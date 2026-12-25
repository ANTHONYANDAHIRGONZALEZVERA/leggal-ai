import type { StateStorage } from 'zustand/middleware';

import { reiniciarMock, transporteSimulado, USUARIO_DEMO } from '../mock';
import { datosDe } from '../mock-datos';
import {
  CLAVE_GUARDADO,
  cargarEstado,
  ESPERA_GUARDADO_MS,
  guardarAhora,
  restaurarEstado,
  usarAlmacen,
  VERSION_GUARDADO,
} from '../mock-guardado';

// La API simulada guarda en el teléfono lo que la persona cambia: al cerrar y
// abrir la app (Expo Go) siguen la voz de Ajustes, la foto, los casos...
// "Cerrar la app" aquí es volver a los datos iniciales (reiniciarMock) y
// "abrirla" es cargar lo guardado.

type Respuesta = { estado: number; datos: any };
async function pedir(metodo: string, ruta: string, cuerpo?: object, token?: string): Promise<Respuesta> {
  const r = await transporteSimulado(`https://x${ruta}`, {
    method: metodo,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const texto = await r.text();
  return { estado: r.status, datos: texto ? JSON.parse(texto) : undefined };
}
const entrarDemo = () => pedir('POST', '/auth/login', { correo: USUARIO_DEMO.correo, contrasena: USUARIO_DEMO.contrasena });

let archivo: Map<string, string>;
const almacen: StateStorage = {
  getItem: (clave) => archivo.get(clave) ?? null,
  setItem: (clave, valor) => void archivo.set(clave, valor),
  removeItem: (clave) => void archivo.delete(clave),
};
const escrituras = jest.fn();

async function cerrarYAbrirLaApp() {
  await guardarAhora();
  reiniciarMock();
  return cargarEstado();
}

beforeEach(() => {
  archivo = new Map();
  escrituras.mockClear();
  usarAlmacen({ ...almacen, setItem: (c, v) => (escrituras(), almacen.setItem(c, v)) });
  reiniciarMock();
});
afterAll(() => usarAlmacen(null));

test('la voz de Ajustes y la foto siguen al cerrar y abrir la app, con la misma sesión', async () => {
  const { datos: sesion } = await entrarDemo();
  await pedir('PATCH', '/users/me/ajustes', { asistente: { voz: 'masculina' } }, sesion.tokenAcceso);
  await transporteSimulado('https://x/users/me/avatar', {
    method: 'POST',
    headers: { Authorization: `Bearer ${sesion.tokenAcceso}` },
    archivo: { campo: 'foto', uri: 'file:///foto.jpg', nombre: 'foto.jpg', tipo: 'image/jpeg' },
  });

  expect(await cerrarYAbrirLaApp()).toBe(true);

  // La sesión guardada en el teléfono sigue sirviendo después de abrir la app.
  const { estado, datos: renovada } = await pedir('POST', '/auth/refresh', { tokenRefresco: sesion.tokenRefresco });
  expect(estado).toBe(200);
  expect(renovada.usuario.fotoUrl).toBe('file:///foto.jpg');
  const { datos: ajustes } = await pedir('GET', '/users/me/ajustes', undefined, renovada.tokenAcceso);
  expect(ajustes.asistente.voz).toBe('masculina');
});

test('los datos de trabajo (un caso nuevo) también se recuperan', async () => {
  const antes = datosDe('emp-accons').casos.length;
  datosDe('emp-accons').casos.push({ ...datosDe('emp-accons').casos[0], id: 'cas-guardado' });

  await cerrarYAbrirLaApp();

  expect(datosDe('emp-accons').casos).toHaveLength(antes + 1);
  expect(datosDe('emp-accons').casos.at(-1)?.id).toBe('cas-guardado');
});

test('lo guardado de otra versión o un archivo dañado no se usa: quedan los datos iniciales', async () => {
  const { datos: sesion } = await entrarDemo();
  await pedir('PATCH', '/users/me/ajustes', { asistente: { voz: 'masculina' } }, sesion.tokenAcceso);
  await guardarAhora();
  const guardado = archivo.get(CLAVE_GUARDADO)!;
  const vozTrasAbrir = async () => {
    const { datos } = await entrarDemo();
    return (await pedir('GET', '/users/me/ajustes', undefined, datos.tokenAcceso)).datos.asistente.voz;
  };

  reiniciarMock();
  expect(restaurarEstado(guardado.replace(`"version":${VERSION_GUARDADO}`, `"version":${VERSION_GUARDADO + 1}`))).toBe(false);
  expect(await vozTrasAbrir()).toBe('femenina');

  reiniciarMock();
  expect(restaurarEstado(guardado.slice(0, 40))).toBe(false);
  expect(await vozTrasAbrir()).toBe('femenina');
});

test('varios cambios seguidos se escriben una sola vez y una consulta no escribe', async () => {
  jest.useFakeTimers();
  try {
    const pedido = entrarDemo();
    await jest.advanceTimersByTimeAsync(0);
    const { datos: sesion } = await pedido;
    await jest.advanceTimersByTimeAsync(ESPERA_GUARDADO_MS);
    escrituras.mockClear();

    for (const voz of ['masculina', 'femenina', 'masculina']) {
      const p = pedir('PATCH', '/users/me/ajustes', { asistente: { voz } }, sesion.tokenAcceso);
      await jest.advanceTimersByTimeAsync(0);
      await p;
    }
    await jest.advanceTimersByTimeAsync(ESPERA_GUARDADO_MS);
    expect(escrituras).toHaveBeenCalledTimes(1);

    const consulta = pedir('GET', '/users/me/ajustes', undefined, sesion.tokenAcceso);
    await jest.advanceTimersByTimeAsync(ESPERA_GUARDADO_MS);
    await consulta;
    expect(escrituras).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
  }
});

test('en las demás pruebas (sin almacén) la API simulada no guarda nada', async () => {
  usarAlmacen(null);
  const { datos: sesion } = await entrarDemo();
  await pedir('PATCH', '/users/me/ajustes', { asistente: { voz: 'masculina' } }, sesion.tokenAcceso);
  await guardarAhora();

  expect(archivo.size).toBe(0);
  expect(await cargarEstado()).toBe(false);
});

test('Map se guarda completo aunque tenga su propio toJSON (así pasa en el teléfono)', async () => {
  // En Expo Go algo le agrega toJSON a Map y devuelve {}: sin cuidarlo, se
  // guardaba el archivo vacío y al abrir la app se perdían todos los datos.
  const propio = Object.getOwnPropertyDescriptor(Map.prototype, 'toJSON');
  // eslint-disable-next-line no-extend-native -- se imita el Map del teléfono y se devuelve al terminar
  Object.defineProperty(Map.prototype, 'toJSON', { value: () => ({}), configurable: true });
  try {
    const { datos: sesion } = await entrarDemo();
    await pedir('PATCH', '/users/me/ajustes', { asistente: { voz: 'masculina' } }, sesion.tokenAcceso);
    await cerrarYAbrirLaApp();
  } finally {
    // eslint-disable-next-line no-extend-native -- se imita el Map del teléfono y se devuelve al terminar
    if (propio) Object.defineProperty(Map.prototype, 'toJSON', propio);
    else delete (Map.prototype as { toJSON?: unknown }).toJSON;
  }

  const { datos } = await entrarDemo();
  expect(datos.usuario.id).toBe('usr-demo');
  const { datos: ajustes } = await pedir('GET', '/users/me/ajustes', undefined, datos.tokenAcceso);
  expect(ajustes.asistente.voz).toBe('masculina');
});
