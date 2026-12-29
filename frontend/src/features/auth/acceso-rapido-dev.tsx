import { useState } from 'react';
import { View } from 'react-native';

import { AvisoError } from '@/components/aviso-error';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { aplicarErrorApi } from '@/services/api/errores-formulario';
import { configApi } from '@/services/api/config';
import { reiniciarCuentaNueva, USUARIO_DEMO, USUARIO_NUEVO, USUARIO_PERSONAL } from '@/services/api/mock';
import { useSesion } from '@/services/sesion';
import { colors, radius, spacing } from '@/theme';

import { iniciarSesion } from './api';

/**
 * Se ve solo con la API simulada, y además en desarrollo o en el APK de
 * demostración (EXPO_PUBLIC_MODO_DEMO, perfil "preview" de eas.json). En la app
 * de producción `__DEV__` es false y no hay modo demo, así que no aparece.
 */
export function debeMostrarAccesoRapido(desarrollo: boolean, config: { usarMock: boolean; modoDemo: boolean }) {
  return config.usarMock && (desarrollo || config.modoDemo);
}

export const mostrarAccesoRapido = debeMostrarAccesoRapido(__DEV__, configApi);

const cuentas = [
  { titulo: 'Demo · Empresa', cuenta: USUARIO_DEMO },
  { titulo: 'Personal · Inicio', cuenta: USUARIO_PERSONAL },
  // Cada vez empieza el onboarding desde cero, aunque ya lo haya terminado.
  { titulo: 'Cuenta nueva · Onboarding', cuenta: USUARIO_NUEVO, antes: reiniciarCuentaNueva },
] as const;

// Atajo para revisar pantallas sin escribir correo y contraseña cada vez:
// entra con una de las cuentas de prueba de la API simulada.
export function AccesoRapidoDev() {
  const iniciar = useSesion((s) => s.iniciar);
  const [error, setError] = useState<string>();

  if (!mostrarAccesoRapido) return null;

  async function entrar({ correo, contrasena }: { correo: string; contrasena: string }, antes?: () => void) {
    setError(undefined);
    try {
      antes?.();
      iniciar(await iniciarSesion({ correo, contrasena }));
    } catch (e) {
      setError(aplicarErrorApi(e, () => {}, []));
    }
  }

  return (
    <View
      style={{
        alignSelf: 'stretch',
        gap: spacing.xs,
        padding: spacing.sm,
        borderRadius: radius.campo,
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: colors.bordeFuerte,
      }}>
      <Texto variante="nota" style={{ textAlign: 'center' }}>
        {configApi.modoDemo ? 'Modo demo · datos simulados, sin backend' : 'Solo desarrollo · entrar sin escribir'}
      </Texto>
      <View style={{ flexDirection: 'row', gap: spacing.xs }}>
        {cuentas.map(({ titulo, cuenta, ...opciones }) => (
          <Presionable
            key={cuenta.correo}
            accessibilityLabel={`Entrar como ${titulo}`}
            onPress={() => void entrar(cuenta, 'antes' in opciones ? opciones.antes : undefined)}
            style={{
              flex: 1,
              minHeight: 40,
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: spacing.xs,
              borderRadius: radius.completo,
              backgroundColor: colors.superficie,
              borderWidth: 1,
              borderColor: colors.borde,
            }}>
            <Texto variante="chip" style={{ textAlign: 'center' }}>
              {titulo}
            </Texto>
          </Presionable>
        ))}
      </View>
      <AvisoError mensaje={error} />
    </View>
  );
}
