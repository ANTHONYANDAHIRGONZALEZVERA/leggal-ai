import { t } from '@lingui/core/macro';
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
 * Solo con la API simulada, que únicamente existe en desarrollo o en Expo Go
 * (services/api/config.ts). En la app publicada este bloque no se muestra.
 */
export const mostrarAccesoRapido = configApi.usarMock;

const cuentas = [
  { get titulo() { return t`Demo · Empresa`; }, cuenta: USUARIO_DEMO },
  { get titulo() { return t`Personal · Inicio`; }, cuenta: USUARIO_PERSONAL },
  // Cada vez empieza el onboarding desde cero, aunque ya lo haya terminado.
  { get titulo() { return t`Cuenta nueva · Onboarding`; }, cuenta: USUARIO_NUEVO, antes: reiniciarCuentaNueva },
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
        {t`Solo desarrollo · entrar sin escribir`}
      </Texto>
      <View style={{ flexDirection: 'row', gap: spacing.xs }}>
        {cuentas.map(({ titulo, cuenta, ...opciones }) => (
          <Presionable
            key={cuenta.correo}
            accessibilityLabel={t`Entrar como ${titulo}`}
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
