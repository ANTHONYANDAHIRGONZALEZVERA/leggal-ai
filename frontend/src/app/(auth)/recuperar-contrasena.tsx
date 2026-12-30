import { t } from '@lingui/core/macro';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { BackHandler, ScrollView, View } from 'react-native';

import { Aparecer } from '@/components/aparecer';
import { AvisoError } from '@/components/aviso-error';
import { Boton } from '@/components/boton';
import { BotonVolver } from '@/components/boton-volver';
import { CampoCodigo } from '@/components/campo-codigo';
import { CampoTexto } from '@/components/campo-texto';
import { EscenaCodigo } from '@/components/escena-codigo';
import { MedidorContrasena } from '@/components/medidor-contrasena';
import { PantallaConEsfera } from '@/components/pantalla-con-esfera';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { TituloDestacado } from '@/components/titulo-destacado';
import { pedirCodigoContrasena, restablecerContrasena } from '@/features/auth/api';
import {
  esquemaCorreo,
  esquemaNuevaContrasena,
  MINIMO_CONTRASENA,
  type DatosCorreo,
  type DatosNuevaContrasena,
} from '@/features/auth/esquemas';
import { comoReloj, useCuentaRegresiva } from '@/features/auth/use-cuenta-regresiva';
import { ErrorApi } from '@/services/api/errores';
import { colors, fontFamily, MARGEN_PANTALLA, spacing } from '@/theme';

/** Espera entre reenvíos (plan B27/B28). */
const ESPERA_REENVIO_S = 45;
/** Errores que corresponden al código (se muestran debajo de las cajas). */
const ERRORES_DEL_CODIGO = ['CODIGO_INCORRECTO', 'CODIGO_EXPIRADO', 'DEMASIADOS_INTENTOS'];

type Paso = 'correo' | 'codigo' | 'listo';

// "¿Olvidaste tu contraseña?" (F24): 1) el correo, 2) el código que llega y la
// contraseña nueva, 3) listo. Es el diseño "Recuperar contraseña" con
// "enlace" cambiado por "código" (plan). Por seguridad, el paso 1 siempre
// avanza: no revela si el correo tiene cuenta.
export default function RecuperarContrasena() {
  const [paso, setPaso] = useState<Paso>('correo');
  const [correo, setCorreo] = useState('');
  const { restante, reiniciar } = useCuentaRegresiva(ESPERA_REENVIO_S);

  const formularioCorreo = useForm<DatosCorreo>({ resolver: zodResolver(esquemaCorreo), defaultValues: { correo: '' } });
  const formularioNueva = useForm<DatosNuevaContrasena>({
    resolver: zodResolver(esquemaNuevaContrasena),
    defaultValues: { codigo: '', contrasena: '' },
  });

  const cambiar = useMutation({
    mutationFn: (datos: DatosNuevaContrasena) => restablecerContrasena({ correo, ...datos }),
    onSuccess: () => setPaso('listo'),
    onError: (error) => {
      if (!(error instanceof ErrorApi)) return;
      if (ERRORES_DEL_CODIGO.includes(error.codigo)) formularioNueva.setError('codigo', { message: error.message });
      else if (error.campos?.contrasena) formularioNueva.setError('contrasena', { message: error.campos.contrasena });
    },
  });

  const pedirCodigo = useMutation({
    mutationFn: pedirCodigoContrasena,
    onSuccess: (_vacio, enviado) => {
      setCorreo(enviado);
      reiniciar();
      // Al reenviar, el código anterior ya no sirve: se borran los dígitos y su error.
      formularioNueva.resetField('codigo');
      cambiar.reset();
      setPaso('codigo');
    },
  });

  const enviarCorreo = formularioCorreo.handleSubmit(({ correo: escrito }) => pedirCodigo.mutate(escrito));
  const enviarNueva = formularioNueva.handleSubmit((datos) => cambiar.mutate(datos));
  const errorGeneral =
    cambiar.error instanceof ErrorApi && (ERRORES_DEL_CODIGO.includes(cambiar.error.codigo) || cambiar.error.campos?.contrasena)
      ? undefined
      : cambiar.error?.message;

  function volver() {
    if (paso === 'codigo') {
      formularioNueva.reset();
      cambiar.reset();
      setPaso('correo');
    } else if (router.canGoBack()) router.back();
    else router.replace('/iniciar-sesion');
  }

  // En el paso del código, el "atrás" del teléfono hace lo mismo que la flecha:
  // vuelve al paso del correo (sin perder la pantalla ni lo escrito en el correo).
  useFocusEffect(
    useCallback(() => {
      if (paso !== 'codigo') return;
      const suscripcion = BackHandler.addEventListener('hardwareBackPress', () => {
        volver();
        return true;
      });
      return () => suscripcion.remove();
      // volver solo depende del paso.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [paso]),
  );

  return (
    <PantallaConEsfera>
      <StatusBar style="auto" />
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ flexGrow: 1 }}>
        <View style={{ paddingTop: spacing.xs, paddingHorizontal: spacing.md }}>
          <BotonVolver onPress={volver} />
        </View>

        <EscenaCodigo
          icono={paso === 'listo' ? 'check' : 'candado'}
          color={paso === 'listo' ? colors.verdeAzuladoOscuro : colors.acento}
          fondo="ondas"
        />

        <View style={{ flex: 1, paddingHorizontal: MARGEN_PANTALLA }}>
          {paso === 'correo' && (
            <Aparecer key="correo" style={{ gap: 8 }}>
              <TituloDestacado texto={t`¿Olvidaste tu`} destacado={t`contraseña?`} />
              <Texto variante="subtitulo">{t`Escribe tu correo y te enviaremos un código para crear una nueva.`}</Texto>
              <View style={{ paddingTop: 18 }}>
                <Controller
                  control={formularioCorreo.control}
                  name="correo"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <CampoTexto
                      etiqueta={t`Correo electrónico`}
                      placeholder={t`nombre@empresa.com`}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoComplete="email"
                      textContentType="emailAddress"
                      returnKeyType="send"
                      onSubmitEditing={() => enviarCorreo()}
                      value={value}
                      onChangeText={onChange}
                      onBlur={onBlur}
                      error={formularioCorreo.formState.errors.correo?.message}
                    />
                  )}
                />
              </View>
            </Aparecer>
          )}

          {paso === 'codigo' && (
            <Aparecer key="codigo" style={{ gap: 8 }}>
              <TituloDestacado texto={t`Crea una`} destacado={t`nueva`} />
              <Texto variante="subtitulo">
                {t`Si hay una cuenta con`}{' '}
                <Texto variante="subtitulo" style={{ color: colors.texto, fontFamily: fontFamily.bold }}>
                  {correo}
                </Texto>
                {t`, te llegó un código de 6 dígitos. Vence en 10 minutos.`}
              </Texto>
              <View style={{ paddingTop: 18, gap: 8 }}>
                <Controller
                  control={formularioNueva.control}
                  name="codigo"
                  render={({ field: { onChange, value } }) => (
                    <CampoCodigo
                      tipo="numerico"
                      valor={value}
                      onCambiar={(nuevo) => {
                        onChange(nuevo);
                        if (formularioNueva.formState.errors.codigo) formularioNueva.clearErrors('codigo');
                      }}
                      error={Boolean(formularioNueva.formState.errors.codigo)}
                    />
                  )}
                />
                {formularioNueva.formState.errors.codigo && (
                  <Texto variante="nota" accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: colors.error }}>
                    {formularioNueva.formState.errors.codigo.message}
                  </Texto>
                )}
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Texto variante="nota">{t`¿No llegó?`}{' '}</Texto>
                  {restante > 0 ? (
                    <Texto variante="nota" style={{ fontFamily: fontFamily.bold, fontVariant: ['tabular-nums'] }} accessibilityLabel={t`Podrás reenviar el código en ${restante} segundos`}>
                      {t`Reenviar código en`}{' '}{comoReloj(restante)}
                    </Texto>
                  ) : (
                    <Presionable accessibilityRole="button" hitSlop={12} disabled={pedirCodigo.isPending} onPress={() => pedirCodigo.mutate(correo)}>
                      <Texto variante="enlace">{pedirCodigo.isPending ? t`Enviando…` : t`Reenviar código`}</Texto>
                    </Presionable>
                  )}
                </View>
              </View>
              <View style={{ paddingTop: 10 }}>
                <Controller
                  control={formularioNueva.control}
                  name="contrasena"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <>
                      <CampoTexto
                        etiqueta={t`Contraseña nueva`}
                        placeholder={t`Mínimo ${MINIMO_CONTRASENA} caracteres`}
                        secureTextEntry
                        autoComplete="new-password"
                        textContentType="newPassword"
                        returnKeyType="done"
                        onSubmitEditing={() => enviarNueva()}
                        value={value}
                        onChangeText={onChange}
                        onBlur={onBlur}
                        error={formularioNueva.formState.errors.contrasena?.message}
                      />
                      <MedidorContrasena contrasena={value} />
                    </>
                  )}
                />
              </View>
              <Presionable accessibilityRole="button" style={{ alignSelf: 'flex-start', paddingVertical: 10 }} onPress={volver}>
                <Texto variante="enlace">{t`Usar otro correo`}</Texto>
              </Presionable>
            </Aparecer>
          )}

          {paso === 'listo' && (
            <Aparecer key="listo" style={{ alignItems: 'center', gap: 8 }}>
              <TituloDestacado texto={t`Contraseña`} destacado={t`actualizada`} />
              <Texto variante="subtitulo" style={{ textAlign: 'center' }}>
                {t`Ya puedes iniciar sesión con tu contraseña nueva. Por seguridad, cerramos tu sesión en los demás dispositivos.`}
              </Texto>
            </Aparecer>
          )}

          <View style={{ flex: 1, minHeight: spacing.xxl }} />

          <View style={{ gap: 12, paddingBottom: spacing.xl }}>
            {paso === 'correo' && (
              <>
                <AvisoError mensaje={pedirCodigo.error?.message} />
                <Boton titulo={t`Enviar código`} icono="flecha" cargando={pedirCodigo.isPending} onPress={() => enviarCorreo()} />
              </>
            )}
            {paso === 'codigo' && (
              <>
                {/* También si falla "Reenviar código" (antes solo se veía en el paso 1). */}
                <AvisoError mensaje={errorGeneral ?? pedirCodigo.error?.message} />
                <Boton titulo={t`Cambiar contraseña`} icono="flecha" cargando={cambiar.isPending} onPress={() => enviarNueva()} />
              </>
            )}
            {paso === 'listo' && <Boton titulo={t`Iniciar sesión`} icono="flecha" onPress={() => router.replace('/iniciar-sesion')} />}
          </View>
        </View>
      </ScrollView>
    </PantallaConEsfera>
  );
}
