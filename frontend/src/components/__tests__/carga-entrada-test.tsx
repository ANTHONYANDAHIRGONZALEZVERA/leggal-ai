import { renderHook } from '@testing-library/react-native';

import { useListaUnaVez } from '../carga-entrada';

jest.mock('../icono', () => ({ Icono: () => null }));

// La carga al entrar se muestra una sola vez: si después la pantalla vuelve a
// cargar (por ejemplo, al elegir otro espacio), no la tapa de nuevo.
describe('useListaUnaVez', () => {
  test('mientras no está todo listo, no está lista', async () => {
    const { result } = await renderHook(() => useListaUnaVez(false));

    expect(result.current).toBe(false);
  });

  test('cuando ya estuvo lista, sigue lista aunque vuelva a cargar', async () => {
    const { result, rerender } = await renderHook(({ listo }: { listo: boolean }) => useListaUnaVez(listo), { initialProps: { listo: false } });

    await rerender({ listo: true });
    expect(result.current).toBe(true);

    // Otro espacio: los datos se vuelven a pedir.
    await rerender({ listo: false });
    expect(result.current).toBe(true);
  });
});
