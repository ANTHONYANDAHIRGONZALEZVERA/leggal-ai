import { screen, userEvent, waitFor } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';

import EditarPerfil from '@/app/editar-perfil';
import Mas from '@/app/(tabs)/mas';
import { iniciarSesion } from '@/features/auth/api';
import { renderizar } from '@/pruebas/renderizar';
import { ErrorApi } from '@/services/api/errores';
import { reiniciarMock, transporteSimulado, USUARIO_DEMO } from '@/services/api/mock';
import { useSesion } from '@/services/sesion';

import * as perfilApi from '../api';

jest.mock('@/components/esfera', () => ({ Esfera: () => null }));
jest.mock('@/components/icono', () => ({ Icono: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn(), push: jest.fn(), navigate: jest.fn(), canGoBack: jest.fn(() => true) },
  useFocusEffect: (efecto: () => void | (() => void)) => require('react').useEffect(efecto, [efecto]),
}));
// Selector y recorte del sistema: dobles que devuelven una foto lista.
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  getCameraPermissionsAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(),
}));
jest.mock('expo-image-manipulator', () => {
  const contexto = {
    crop: () => contexto,
    resize: () => contexto,
    renderAsync: async () => ({ saveAsync: async () => ({ uri: 'file:///cache/lista.jpg' }) }),
  };
  return { SaveFormat: { JPEG: 'jpeg' }, ImageManipulator: { manipulate: () => contexto } };
});

const FOTO = { uri: 'file:///fotos/yo.jpg', width: 1000, height: 1000, type: 'image', mimeType: 'image/jpeg', fileSize: 900_000 } as const;

beforeEach(async () => {
  jest.clearAllMocks();
  jest.restoreAllMocks();
  reiniciarMock();
  useSesion.getState().iniciar(await iniciarSesion(USUARIO_DEMO));
  jest.mocked(ImagePicker).launchImageLibraryAsync.mockResolvedValue({ canceled: false, assets: [FOTO] });
});

async function elegirDeLaGaleria(user: ReturnType<typeof userEvent.setup>, boton: 'Subir foto' | 'Cambiar foto') {
  await user.press(await screen.findByRole('button', { name: boton }));
  await user.press(screen.getByText('Elegir de la galería'));
}

// "Editar perfil": la foto se sube apenas se elige (POST /users/me/avatar).
describe('Editar perfil: foto', () => {
  test('al elegir de la galería se sube la foto preparada y se ve en lugar de las iniciales', async () => {
    const subir = jest.spyOn(perfilApi, 'subirFoto');
    const user = userEvent.setup();
    await renderizar(<EditarPerfil />);
    expect(await screen.findByLabelText('Avatar con las iniciales U D')).toBeOnTheScreen();

    await elegirDeLaGaleria(user, 'Subir foto');

    expect(await screen.findByText('Foto actualizada')).toBeOnTheScreen();
    // Sube la foto ya recortada y sin EXIF, no la original.
    expect(subir).toHaveBeenCalledWith('file:///cache/lista.jpg');
    // La consulta del perfil avisa a la pantalla un instante después del aviso.
    expect(await screen.findByLabelText('Tu foto de perfil')).toBeOnTheScreen();
    expect(useSesion.getState().usuario?.fotoUrl).toBe('file:///cache/lista.jpg');
    // El servidor la guardó: otra consulta la trae.
    expect((await perfilApi.consultarPerfil()).usuario.fotoUrl).toBe('file:///cache/lista.jpg');
  });

  test('"Quitar foto" la borra en el servidor y vuelven las iniciales', async () => {
    const user = userEvent.setup();
    await renderizar(<EditarPerfil />);
    await elegirDeLaGaleria(user, 'Subir foto');
    expect(await screen.findByText('Foto actualizada')).toBeOnTheScreen();

    await user.press(await screen.findByRole('button', { name: 'Cambiar foto' }));
    await user.press(screen.getByText('Quitar foto'));

    expect(await screen.findByText('Foto quitada')).toBeOnTheScreen();
    expect(await screen.findByLabelText('Avatar con las iniciales U D')).toBeOnTheScreen();
    expect(useSesion.getState().usuario?.fotoUrl).toBeNull();
    expect((await perfilApi.consultarPerfil()).usuario.fotoUrl).toBeNull();
  });

  test('si el servidor la rechaza, lo explica y se queda la foto de antes', async () => {
    jest.spyOn(perfilApi, 'subirFoto').mockRejectedValue(new ErrorApi('ARCHIVO_MUY_GRANDE', 413));
    const user = userEvent.setup();
    await renderizar(<EditarPerfil />);

    await elegirDeLaGaleria(user, 'Subir foto');

    expect(await screen.findByText('La foto pesa más de 5 MB. Elige otra.')).toBeOnTheScreen();
    expect(screen.getByLabelText('Avatar con las iniciales U D')).toBeOnTheScreen();
    expect(useSesion.getState().usuario?.fotoUrl).toBeNull();
  });

  test('un tipo de archivo rechazado (400 con campos.foto) se dice con las palabras de la app', async () => {
    jest.spyOn(perfilApi, 'subirFoto').mockRejectedValue(new ErrorApi('VALIDACION', 400, 'Revisa los datos.', { foto: 'no es JPEG/PNG/WEBP' }));
    const user = userEvent.setup();
    await renderizar(<EditarPerfil />);

    await elegirDeLaGaleria(user, 'Subir foto');

    expect(await screen.findByText('Elige una foto en JPG, PNG o WEBP.')).toBeOnTheScreen();
  });

  test('mientras se sube no deja elegir otra', async () => {
    let terminar: () => void = () => undefined;
    jest.spyOn(perfilApi, 'subirFoto').mockImplementation(
      () => new Promise((resolver) => (terminar = () => resolver({ usuario: { ...useSesion.getState().usuario!, fotoUrl: 'file:///cache/lista.jpg' } }))),
    );
    const user = userEvent.setup();
    await renderizar(<EditarPerfil />);

    await elegirDeLaGaleria(user, 'Subir foto');

    await waitFor(() => expect(screen.getByLabelText('Guardando la foto')).toBeOnTheScreen());
    expect(screen.getByRole('button', { name: 'Subir foto' })).toBeDisabled();
    terminar();
    expect(await screen.findByText('Foto actualizada')).toBeOnTheScreen();
  });
});

describe('Foto en Más', () => {
  test('Más muestra la foto de la sesión; sin foto, las iniciales', async () => {
    await renderizar(<Mas />);
    expect(screen.getByLabelText('Avatar con las iniciales U D')).toBeOnTheScreen();
    screen.unmount();

    useSesion.getState().actualizarUsuario({ ...useSesion.getState().usuario!, fotoUrl: 'file:///cache/lista.jpg' });
    await renderizar(<Mas />);
    expect(screen.getByLabelText('Tu foto de perfil')).toBeOnTheScreen();
  });
});

describe('Servidor simulado: foto de perfil', () => {
  const token = () => useSesion.getState().tokens!.acceso;
  const subirComo = (archivo: { campo: string; uri: string; nombre: string; tipo: string }) =>
    transporteSimulado('https://api/users/me/avatar', { method: 'POST', headers: { Authorization: `Bearer ${token()}` }, archivo });

  test('acepta JPEG, PNG o WEBP en el campo "foto" y devuelve el usuario con fotoUrl', async () => {
    const r = await subirComo({ campo: 'foto', uri: 'file:///a.png', nombre: 'a.png', tipo: 'image/png' });
    expect(r.status).toBe(200);
    expect(JSON.parse(await r.text()).usuario.fotoUrl).toBe('file:///a.png');
  });

  test('otro tipo u otro campo: 400 VALIDACION con campos.foto', async () => {
    for (const archivo of [
      { campo: 'foto', uri: 'file:///a.gif', nombre: 'a.gif', tipo: 'image/gif' },
      { campo: 'imagen', uri: 'file:///a.jpg', nombre: 'a.jpg', tipo: 'image/jpeg' },
    ]) {
      const r = await subirComo(archivo);
      expect(r.status).toBe(400);
      expect(JSON.parse(await r.text())).toMatchObject({ codigo: 'VALIDACION', campos: { foto: expect.any(String) } });
    }
  });

  test('sin sesión no se puede subir', async () => {
    const r = await transporteSimulado('https://api/users/me/avatar', { method: 'POST', headers: {}, archivo: { campo: 'foto', uri: 'x', nombre: 'a.jpg', tipo: 'image/jpeg' } });
    expect(r.status).toBe(401);
  });
});
