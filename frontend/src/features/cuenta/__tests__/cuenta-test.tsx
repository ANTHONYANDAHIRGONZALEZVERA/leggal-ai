import { act, renderHook, screen, userEvent, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Speech from 'expo-speech';
import { Alert, type AlertButton, Appearance, Linking } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import Ajustes from '@/app/ajustes';
import Ayuda from '@/app/ayuda';
import Privacidad from '@/app/privacidad';
import Terminos from '@/app/terminos';
import { useMovimientoReducido } from '@/components/use-movimiento-reducido';
import { iniciarSesion } from '@/features/auth/api';
import { filtrarPreguntas } from '@/features/ayuda/preguntas';
import { renderizar } from '@/pruebas/renderizar';
import { api } from '@/services/api';
import { reiniciarMock, USUARIO_DEMO, USUARIO_PERSONAL } from '@/services/api/mock';
import { MINIMO_CAPA_MS, useCambioApariencia } from '@/services/cambio-apariencia';
import { aplicarIdioma } from '@/services/idioma';
import { usePreferencias } from '@/services/preferencias';
import { useSesion } from '@/services/sesion';

import { consultarAjustes, consultarConsentimientos } from '../api';

jest.mock('@/components/esfera', () => ({ Esfera: () => null }));
jest.mock('@/components/icono', () => ({ Icono: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn(), push: jest.fn(), navigate: jest.fn(), canGoBack: jest.fn(() => true) },
  useLocalSearchParams: jest.fn(() => ({})),
}));
// Lo que pide el sistema (accesibilidad del teléfono): por defecto, movimiento normal.
jest.mock('react-native-reanimated', () => {
  const real = jest.requireActual('react-native-reanimated');
  return { __esModule: true, ...real, default: real.default, useReducedMotion: jest.fn(() => false) };
});

// Toca un botón del aviso de confirmación (Alert de React Native).
async function tocarEnAviso(aviso: jest.SpyInstance, texto: string) {
  const botones = aviso.mock.lastCall?.[2] as AlertButton[];
  await act(async () => botones.find((b) => b.text === texto)?.onPress?.());
  // Hasta que se quita la capa "Aplicando…" (si no, el siguiente cambio se ignoraría).
  await waitFor(() => expect(useCambioApariencia.getState().aplicando).toBeNull());
}

const entrar = async (cuenta: { correo: string; contrasena: string }) =>
  useSesion.getState().iniciar(await iniciarSesion(cuenta));

afterEach(() => {
  jest.restoreAllMocks();
  aplicarIdioma('es');
});

beforeEach(async () => {
  jest.clearAllMocks();
  reiniciarMock();
  usePreferencias.setState({ animacionesReducidas: false, tema: 'claro', idioma: null });
  await entrar(USUARIO_DEMO);
});

describe('Ajustes', () => {
  test('voz, velocidad, citar y avisos se guardan en la cuenta al tocarlos', async () => {
    const user = userEvent.setup();
    await renderizar(<Ajustes />);

    await user.press(await screen.findByRole('radio', { name: 'Masculina' }));
    await user.press(screen.getByRole('button', { name: 'Más rápida' }));
    expect(screen.getByText('Rápida')).toBeOnTheScreen();
    await user.press(screen.getByRole('switch', { name: 'Citar siempre el documento' }));
    await user.press(screen.getByRole('switch', { name: 'Resumen diario' }));

    await waitFor(async () =>
      expect(await consultarAjustes()).toEqual({
        asistente: { voz: 'masculina', velocidad: 3, citarSiempre: false },
        notificaciones: { plazos: true, asignaciones: true, resumenDiario: true },
      }),
    );
    expect(screen.getByRole('radio', { name: 'Masculina' })).toBeChecked();
  });

  test('al cambiar la voz o la velocidad se escucha un ejemplo con ese tono y ritmo; al salir se calla', async () => {
    const user = userEvent.setup();
    const { unmount } = await renderizar(<Ajustes />);
    const ejemplo = 'Hola, soy tu asistente legal. Así sonará cuando te lea una respuesta.';

    await user.press(await screen.findByRole('radio', { name: 'Masculina' }));
    expect(Speech.speak).toHaveBeenLastCalledWith(
      ejemplo,
      expect.objectContaining({ language: 'es-ES', rate: 1, pitch: 0.75 }),
    );
    await user.press(screen.getByRole('button', { name: 'Más rápida' }));
    expect(Speech.speak).toHaveBeenLastCalledWith(
      ejemplo,
      expect.objectContaining({ language: 'es-ES', rate: 1.2, pitch: 0.75 }),
    );
    // Cada ejemplo corta el anterior.
    expect(Speech.stop).toHaveBeenCalledTimes(2);

    await unmount();
    expect(Speech.stop).toHaveBeenCalledTimes(3);
  });

  test('"Escuchar ejemplo" suena con la voz elegida sin cambiarla, pasa a "Detener" y vuelve al terminar', async () => {
    const user = userEvent.setup();
    await renderizar(<Ajustes />);
    const ejemplo = 'Hola, soy tu asistente legal. Así sonará cuando te lea una respuesta.';
    // El motor de voz se enciende al abrir Ajustes, antes del primer toque (Android tarda en encenderlo).
    expect(Speech.getAvailableVoicesAsync).toHaveBeenCalled();

    await user.press(await screen.findByRole('button', { name: 'Escuchar un ejemplo de la voz' }));
    expect(Speech.speak).toHaveBeenLastCalledWith(ejemplo, expect.objectContaining({ language: 'es-ES', rate: 1 }));
    // No guarda nada: solo se escucha.
    expect(screen.getByRole('radio', { name: 'Femenina' })).toBeChecked();

    // Mientras suena, el mismo botón lo detiene.
    await user.press(screen.getByRole('button', { name: 'Detener el ejemplo' }));
    expect(Speech.stop).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: 'Escuchar un ejemplo de la voz' })).toBeOnTheScreen();

    // Al terminar solo, vuelve a "Escuchar"; el aviso de un ejemplo ya cortado no cuenta.
    await user.press(screen.getByRole('button', { name: 'Escuchar un ejemplo de la voz' }));
    const primero = jest.mocked(Speech.speak).mock.lastCall![1]!;
    await user.press(screen.getByRole('radio', { name: 'Masculina' }));
    const segundo = jest.mocked(Speech.speak).mock.lastCall![1]!;
    await act(async () => primero.onStopped?.());
    expect(screen.getByRole('button', { name: 'Detener el ejemplo' })).toBeOnTheScreen();
    await act(async () => segundo.onDone?.());
    expect(screen.getByRole('button', { name: 'Escuchar un ejemplo de la voz' })).toBeOnTheScreen();
  });

  test('con dos toques seguidos, la respuesta tardía del primero no hace retroceder la velocidad', async () => {
    const user = userEvent.setup();
    await renderizar(<Ajustes />);
    await screen.findByText('Normal');

    // El servidor contesta al revés: primero el segundo toque, después el primero.
    const respuestas: ((velocidad: number) => void)[] = [];
    const original = api.peticion.bind(api);
    jest.spyOn(api, 'peticion').mockImplementation((ruta, opciones) =>
      opciones?.metodo === 'PATCH'
        ? new Promise((resolver) =>
            respuestas.push((velocidad) =>
              resolver({
                asistente: { voz: 'femenina', velocidad, citarSiempre: true },
                notificaciones: { plazos: true, asignaciones: true, resumenDiario: false },
              }),
            ),
          )
        : original(ruta, opciones),
    );
    await user.press(screen.getByRole('button', { name: 'Más rápida' }));
    await user.press(screen.getByRole('button', { name: 'Más rápida' }));
    expect(screen.getByText('Muy rápida')).toBeOnTheScreen();

    await waitFor(() => expect(respuestas).toHaveLength(2));
    await act(async () => respuestas[1](4));
    await act(async () => respuestas[0](3));
    expect(screen.getByText('Muy rápida')).toBeOnTheScreen();
  });

  test('si el servidor falla, el interruptor vuelve a como estaba y avisa', async () => {
    const user = userEvent.setup();
    await renderizar(<Ajustes />);
    const interruptor = await screen.findByRole('switch', { name: 'Plazos y audiencias' });
    expect(interruptor).toBeChecked();

    const original = api.peticion.bind(api);
    jest
      .spyOn(api, 'peticion')
      .mockImplementation((ruta, opciones) =>
        opciones?.metodo === 'PATCH' ? Promise.reject(new Error('No se pudo guardar')) : original(ruta, opciones),
      );
    await user.press(interruptor);

    expect(await screen.findByText('No se pudo guardar')).toBeOnTheScreen();
    expect(screen.getByRole('switch', { name: 'Plazos y audiencias' })).toBeChecked();
  });

  test('"Animaciones reducidas" es de este teléfono y detiene las animaciones de toda la app', async () => {
    const user = userEvent.setup();
    expect((await renderHook(() => useMovimientoReducido())).result.current).toBe(false);

    await renderizar(<Ajustes />);
    await user.press(screen.getByRole('switch', { name: 'Animaciones reducidas' }));

    expect(usePreferencias.getState().animacionesReducidas).toBe(true);
    expect((await renderHook(() => useMovimientoReducido())).result.current).toBe(true);
    // No viaja al servidor.
    expect(await consultarAjustes()).not.toHaveProperty('animacionesReducidas');
  });

  test('si el sistema pide menos movimiento, también cuenta aunque el ajuste esté apagado', async () => {
    jest.mocked(useReducedMotion).mockReturnValue(true);
    expect((await renderHook(() => useMovimientoReducido())).result.current).toBe(true);
    jest.mocked(useReducedMotion).mockReturnValue(false);
  });

  test('el tema empieza en Claro; solo hay Claro y Oscuro, se guarda en el teléfono y avisa al sistema', async () => {
    const sistema = jest.spyOn(Appearance, 'setColorScheme');
    const user = userEvent.setup();
    await renderizar(<Ajustes />);
    expect(await screen.findByRole('radio', { name: 'Claro' })).toBeChecked();

    const aviso = jest.spyOn(Alert, 'alert');
    await user.press(screen.getByRole('radio', { name: 'Oscuro' }));
    // Primero se confirma: hasta aceptar no cambia nada.
    expect(aviso).toHaveBeenLastCalledWith('¿Cambiar al tema oscuro?', expect.any(String), expect.any(Array));
    expect(usePreferencias.getState().tema).toBe('claro');
    await tocarEnAviso(aviso, 'Aceptar');
    await waitFor(() => expect(usePreferencias.getState().tema).toBe('oscuro'));
    expect(screen.getByRole('radio', { name: 'Oscuro' })).toBeChecked();
    expect(sistema).toHaveBeenLastCalledWith('dark');

    expect(screen.queryByRole('radio', { name: 'Sistema' })).toBeNull();

    // Tocar el que ya está elegido no pregunta nada.
    aviso.mockClear();
    await user.press(screen.getByRole('radio', { name: 'Oscuro' }));
    expect(aviso).not.toHaveBeenCalled();

    // Cancelar deja todo como estaba.
    await user.press(screen.getByRole('radio', { name: 'Claro' }));
    await tocarEnAviso(aviso, 'Cancelar');
    expect(usePreferencias.getState().tema).toBe('oscuro');

    await user.press(screen.getByRole('radio', { name: 'Claro' }));
    await tocarEnAviso(aviso, 'Aceptar');
    await waitFor(() => expect(usePreferencias.getState().tema).toBe('claro'));
    expect(sistema).toHaveBeenLastCalledWith('light');
    // No viaja al servidor.
    expect(await consultarAjustes()).not.toHaveProperty('tema');
  });

  test('el idioma sigue al celular hasta elegirlo; English se guarda en el teléfono y la pantalla queda en inglés', async () => {
    const user = userEvent.setup();
    const { unmount } = await renderizar(<Ajustes />);
    // El "celular" de las pruebas está en español (jest.setup.ts).
    expect(await screen.findByRole('radio', { name: 'Español' })).toBeChecked();

    const aviso = jest.spyOn(Alert, 'alert');
    await user.press(screen.getByRole('radio', { name: 'English' }));
    expect(aviso).toHaveBeenLastCalledWith('¿Cambiar el idioma a English?', expect.any(String), expect.any(Array));
    expect(usePreferencias.getState().idioma).toBeNull();
    await tocarEnAviso(aviso, 'Aceptar');
    await waitFor(() => expect(usePreferencias.getState().idioma).toBe('en'));
    expect(screen.getByRole('radio', { name: 'English' })).toBeChecked();

    // La raíz activa el idioma y vuelve a montar las pantallas (app/_layout.tsx).
    await unmount();
    aplicarIdioma('en');
    await renderizar(<Ajustes />);
    expect(await screen.findByText('Theme')).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeOnTheScreen();
    expect(await screen.findByRole('radio', { name: 'Male' })).toBeOnTheScreen();
    expect(screen.getByText('Normal')).toBeOnTheScreen();
    expect(screen.queryByText('Apariencia')).toBeNull();
    // No viaja al servidor.
    expect(await consultarAjustes()).not.toHaveProperty('idioma');
  });

  test('al aceptar, primero se ve "Aplicando…", después cambia y la capa se va; un segundo toque no hace nada', async () => {
    const { CapaCambioApariencia } = require('@/components/capa-cambio-apariencia');
    const { aplicarCambioApariencia } = require('@/services/cambio-apariencia');
    await renderizar(<CapaCambioApariencia />);
    expect(screen.queryByText('Aplicando el tema oscuro')).toBeNull();

    const inicio = Date.now();
    let termino!: Promise<void>;
    await act(async () => {
      termino = aplicarCambioApariencia({ tipo: 'tema', valor: 'oscuro' });
      // Otro toque mientras se aplica el primero: se ignora.
      void aplicarCambioApariencia({ tipo: 'tema', valor: 'claro' });
    });
    // La capa ya está a la vista y el tema todavía no cambió (se cambia detrás de ella).
    expect(screen.getByText('Aplicando el tema oscuro')).toBeOnTheScreen();
    expect(usePreferencias.getState().tema).toBe('claro');

    await act(() => termino);
    expect(usePreferencias.getState().tema).toBe('oscuro');
    expect(useCambioApariencia.getState().aplicando).toBeNull();
    expect(screen.queryByText('Aplicando el tema oscuro')).toBeNull();
    // Se vio lo suficiente para leerla (no un parpadeo): casi medio segundo.
    expect(MINIMO_CAPA_MS).toBeGreaterThanOrEqual(400);
    expect(Date.now() - inicio).toBeGreaterThanOrEqual(MINIMO_CAPA_MS - 20);
  });

  test('el servidor simulado rechaza valores fuera de rango (400 VALIDACION)', async () => {
    const r = await api
      .peticion('/users/me/ajustes', { metodo: 'PATCH', cuerpo: { asistente: { velocidad: 9 } } })
      .catch((e) => e);
    expect(r).toMatchObject({ codigo: 'VALIDACION', campos: { asistente: expect.any(String) } });
  });
});

describe('Privacidad y datos', () => {
  test('los consentimientos se guardan al tocarlos', async () => {
    const user = userEvent.setup();
    await renderizar(<Privacidad />);

    await user.press(await screen.findByRole('switch', { name: 'Novedades por correo' }));
    await waitFor(async () => expect((await consultarConsentimientos()).novedadesCorreo).toBe(true));
    // La app no recoge métricas: no se pide permiso para algo que no existe.
    expect(screen.getAllByRole('switch')).toHaveLength(2);
  });

  test('"Descargar mis datos" avisa que el enlace llega al correo', async () => {
    const user = userEvent.setup();
    await renderizar(<Privacidad />);

    await user.press(await screen.findByRole('button', { name: 'Descargar mis datos' }));
    expect(await screen.findByText('Listo. Te enviamos el enlace de descarga a tu correo.')).toBeOnTheScreen();
  });

  test('"Ver política" abre Términos en la pestaña Privacidad', async () => {
    const user = userEvent.setup();
    await renderizar(<Privacidad />);

    await user.press(await screen.findByRole('button', { name: 'Ver política de privacidad: Abrir' }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/terminos', params: { pestana: 'privacidad' } });
  });

  test('eliminar pide escribir ELIMINAR; la única Administradora de una empresa no puede', async () => {
    const user = userEvent.setup();
    await renderizar(<Privacidad />);

    await user.press(await screen.findByRole('button', { name: 'Eliminar mi cuenta' }));
    const eliminar = screen.getByRole('button', { name: 'Eliminar definitivamente' });
    expect(eliminar).toBeDisabled();
    await user.type(screen.getByLabelText('Escribe ELIMINAR para confirmar'), 'ELIMINAR');
    expect(eliminar).toBeEnabled();
    await user.press(eliminar);

    expect(await screen.findByText(/Eres el único Administrador de una empresa/)).toBeOnTheScreen();
    expect(useSesion.getState().usuario).not.toBeNull();
  });

  test('sin empresas que dependan de ella, la cuenta se elimina, sale y ya no puede entrar', async () => {
    const user = userEvent.setup();
    useSesion.getState().cerrar();
    await entrar(USUARIO_PERSONAL);
    await renderizar(<Privacidad />);

    await user.press(await screen.findByRole('button', { name: 'Eliminar mi cuenta' }));
    await user.type(screen.getByLabelText('Escribe ELIMINAR para confirmar'), 'ELIMINAR');
    await user.press(screen.getByRole('button', { name: 'Eliminar definitivamente' }));

    await waitFor(() => expect(useSesion.getState().usuario).toBeNull());
    expect(screen.getByText('Tu cuenta se eliminó')).toBeOnTheScreen();
    await expect(iniciarSesion(USUARIO_PERSONAL)).rejects.toMatchObject({ codigo: 'CREDENCIALES_INVALIDAS' });
  });

  test('el servidor exige la palabra aunque la app la salte (400 VALIDACION)', async () => {
    const r = await api.peticion('/users/me', { metodo: 'DELETE', cuerpo: { confirmacion: 'eliminar' } }).catch((e) => e);
    expect(r).toMatchObject({ codigo: 'VALIDACION', campos: { confirmacion: expect.any(String) } });
  });
});

describe('Términos y privacidad', () => {
  test('muestra los Términos; la pestaña Privacidad cambia el documento; Aceptar vuelve', async () => {
    const user = userEvent.setup();
    await renderizar(<Terminos />);

    expect(screen.getByText('1. Uso del servicio')).toBeOnTheScreen();
    expect(screen.getByText('Vigente desde [FECHA DE VIGENCIA]')).toBeOnTheScreen();
    await user.press(screen.getByRole('tab', { name: 'Privacidad' }));
    expect(screen.getByText('1. Datos que tratamos')).toBeOnTheScreen();
    expect(screen.queryByText('1. Uso del servicio')).not.toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Aceptar' }));
    expect(router.back).toHaveBeenCalled();
  });

  test('con ?pestana=privacidad abre directo en Privacidad', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ pestana: 'privacidad' });
    await renderizar(<Terminos />);
    expect(screen.getByRole('tab', { name: 'Privacidad' })).toBeSelected();
    expect(screen.getByText('5. Contacto')).toBeOnTheScreen();
    jest.mocked(useLocalSearchParams).mockReturnValue({});
  });
});

describe('Ayuda', () => {
  test('busca sin importar tildes, filtra por tema y abre una respuesta a la vez', async () => {
    const user = userEvent.setup();
    await renderizar(<Ayuda />);

    await user.type(screen.getByLabelText('Buscar en la ayuda'), 'informe');
    await waitFor(() => expect(screen.queryByText('¿Cómo uso el asistente por voz?')).not.toBeOnTheScreen());
    const pregunta = screen.getByRole('button', { name: '¿Cómo exporto un informe del caso?' });
    await user.press(pregunta);
    expect(screen.getByText(/elige Exportar informe/)).toBeOnTheScreen();
    expect(pregunta).toBeExpanded();

    await user.clear(screen.getByLabelText('Buscar en la ayuda'));
    await user.press(screen.getByRole('button', { name: 'Cuenta' }));
    expect(screen.getByText('¿Cómo elimino mi cuenta?')).toBeOnTheScreen();
    expect(screen.queryByText('¿Quién ve mis documentos?')).not.toBeOnTheScreen();
  });

  test('sin resultados invita a escribir a soporte', async () => {
    const user = userEvent.setup();
    await renderizar(<Ayuda />);
    await user.type(screen.getByLabelText('Buscar en la ayuda'), 'xyz');
    expect(await screen.findByText('No encontramos ese tema. Escríbenos y te ayudamos.')).toBeOnTheScreen();
  });

  test('"Escribir a soporte" abre el correo; si no hay app de correo, dice a dónde escribir', async () => {
    const user = userEvent.setup();
    const abrir = jest.spyOn(Linking, 'openURL').mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('sin app'));
    await renderizar(<Ayuda />);

    await user.press(screen.getByRole('button', { name: 'Escribir a soporte' }));
    expect(abrir).toHaveBeenLastCalledWith(expect.stringMatching(/^mailto:soporte@leggal\.ai\?subject=/));
    await user.press(screen.getByRole('button', { name: 'Escribir a soporte' }));
    expect(await screen.findByText('No encontramos una app de correo. Escríbenos a soporte@leggal.ai')).toBeOnTheScreen();
  });

  test('la búsqueda mira pregunta y respuesta', () => {
    expect(filtrarPreguntas('microfono', null).map((p) => p.pregunta)).toEqual(['¿Cómo uso el asistente por voz?']);
    expect(filtrarPreguntas('', 'Empresas')).toHaveLength(1);
  });
});
