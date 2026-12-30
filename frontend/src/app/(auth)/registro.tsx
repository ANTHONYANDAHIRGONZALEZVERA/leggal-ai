import { t } from '@lingui/core/macro';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useRef } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { ScrollView, View, type TextInputInstance } from 'react-native';

import { Aparecer } from '@/components/aparecer';
import { AvisoError } from '@/components/aviso-error';
import { Boton } from '@/components/boton';
import { BotonVolver } from '@/components/boton-volver';
import { CampoTexto } from '@/components/campo-texto';
import { Casilla } from '@/components/casilla';
import { Esfera } from '@/components/esfera';
import { MedidorContrasena } from '@/components/medidor-contrasena';
import { Ondas } from '@/components/ondas';
import { PantallaConEsfera } from '@/components/pantalla-con-esfera';
import { SeparadorTexto } from '@/components/separador-texto';
import { Texto } from '@/components/texto';
import { TituloDestacado } from '@/components/titulo-destacado';
import { registrarse } from '@/features/auth/api';
import { esquemaRegistro, MINIMO_CONTRASENA, type DatosRegistro } from '@/features/auth/esquemas';
import { useEntrarConGoogle } from '@/features/auth/use-entrar-con-google';
import { useEnvioSesion } from '@/features/auth/use-envio-sesion';
import { colors, MARGEN_PANTALLA, spacing, type } from '@/theme';

// "Crea tu cuenta" del diseño. Facebook queda fuera en la beta.
export default function Registro() {
  const campoCorreo = useRef<TextInputInstance>(null);
  const campoContrasena = useRef<TextInputInstance>(null);
  const {
    control,
    handleSubmit,
    getValues,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<DatosRegistro>({
    resolver: zodResolver(esquemaRegistro),
    defaultValues: { nombre: '', correo: '', contrasena: '', aceptaTerminos: false },
  });

  // Crea la cuenta; la navegación lleva sola al onboarding porque una cuenta
  // nueva no lo tiene completo. "Revisa tu correo" (F23) irá en medio.
  const { enviar, errorGeneral } = useEnvioSesion({
    peticion: registrarse,
    setError,
    campos: ['nombre', 'correo', 'contrasena'],
  });
  const crear = handleSubmit(enviar);
  // Con la casilla marcada, Google no vuelve a preguntar por los Términos.
  const google = useEntrarConGoogle({ terminosAceptados: () => getValues('aceptaTerminos') });

  return (
    <PantallaConEsfera
      decoracion={
        <>
          <Esfera ancho={170} alto={140} ciclo={10000} flotar style={{ position: 'absolute', right: -30, top: 30 }} />
          <Ondas juego="registro" style={{ position: 'absolute', left: 0, right: 0, top: 120 }} />
        </>
      }>
      <StatusBar style="auto" />
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ flexGrow: 1 }}>
        <View style={{ paddingTop: spacing.xs, paddingHorizontal: spacing.md }}>
          <BotonVolver respaldo="/iniciar-sesion" />
        </View>

        <View style={{ flex: 1, paddingHorizontal: MARGEN_PANTALLA }}>
          <Aparecer style={{ paddingTop: spacing.xxl, gap: 6 }}>
            <TituloDestacado texto={t`Crea tu`} destacado={t`cuenta`} style={{ transform: [{ translateY: -7 }] }} />
            <Texto variante="subtitulo" style={{ transform: [{ translateY: -16 }] }}>
              {t`Toma menos de un minuto.`}
            </Texto>
          </Aparecer>

          <Aparecer retraso={100} style={{ paddingTop: spacing.lg, gap: spacing.md }}>
            <Boton
              titulo={t`Google`}
              variante="google"
              cargando={google.cargando}
              deshabilitado={isSubmitting}
              onPress={() => void google.entrar()}
            />
            <SeparadorTexto texto={t`o regístrate con tu correo`} />
          </Aparecer>

          <Aparecer retraso={200} style={{ paddingTop: 14, gap: spacing.sm }}>
            <Controller
              control={control}
              name="nombre"
              render={({ field: { onChange, onBlur, value } }) => (
                <CampoTexto
                  etiqueta={t`Nombres y apellidos`}
                  placeholder={t`Tu nombre completo`}
                  autoCapitalize="words"
                  autoComplete="name"
                  textContentType="name"
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => campoCorreo.current?.focus()}
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.nombre?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="correo"
              render={({ field: { onChange, onBlur, value } }) => (
                <CampoTexto
                  ref={campoCorreo}
                  etiqueta={t`Correo electrónico`}
                  placeholder={t`nombre@empresa.com`}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
                  textContentType="emailAddress"
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => campoContrasena.current?.focus()}
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.correo?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="contrasena"
              render={({ field: { onChange, onBlur, value } }) => (
                <>
                  <CampoTexto
                    ref={campoContrasena}
                    etiqueta={t`Contraseña`}
                    placeholder={t`Mínimo ${MINIMO_CONTRASENA} caracteres`}
                    secureTextEntry
                    autoComplete="new-password"
                    textContentType="newPassword"
                    returnKeyType="done"
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    error={errors.contrasena?.message}
                  />
                  <MedidorContrasena contrasena={value} />
                </>
              )}
            />
          </Aparecer>

          <Aparecer retraso={300} style={{ paddingTop: spacing.md, gap: 6 }}>
            <Controller
              control={control}
              name="aceptaTerminos"
              render={({ field: { onChange, value } }) => (
                <Casilla
                  marcada={value}
                  onCambiar={onChange}
                  error={!!errors.aceptaTerminos}
                  accessibilityLabel={t`Acepto los Términos y la Política de privacidad y tratamiento de datos`}
                  enlaces={[
                    { nombre: 'terminos', etiqueta: t`Leer los Términos`, abrir: () => router.push('/terminos') },
                    {
                      nombre: 'privacidad',
                      etiqueta: t`Leer la Política de privacidad`,
                      abrir: () => router.push({ pathname: '/terminos', params: { pestana: 'privacidad' } }),
                    },
                  ]}>
                  {/* Los nombres abren "Términos y privacidad" en su pestaña. */}
                  <Texto variante="cuerpo" style={{ fontSize: 13, lineHeight: 19, color: colors.etiqueta }}>
                    {t`Acepto los`}{' '}
                    <Texto variante="enlace" accessibilityRole="link" onPress={() => router.push('/terminos')}>
                      {t`Términos`}
                    </Texto>{' '}
                    {t`y la`}{' '}
                    <Texto
                      variante="enlace"
                      accessibilityRole="link"
                      onPress={() => router.push({ pathname: '/terminos', params: { pestana: 'privacidad' } })}>
                      {t`Política de privacidad y tratamiento de datos`}
                    </Texto>
                    .
                  </Texto>
                </Casilla>
              )}
            />
            {errors.aceptaTerminos && (
              <Texto variante="nota" style={{ color: colors.error }} accessibilityLiveRegion="polite">
                {errors.aceptaTerminos.message}
              </Texto>
            )}
          </Aparecer>

          <View style={{ flex: 1, minHeight: spacing.xxl }} />

          <View style={{ alignItems: 'center', gap: 14, paddingBottom: spacing.xl }}>
            <AvisoError mensaje={google.error ?? errorGeneral} />
            <Boton
              titulo={t`Crear cuenta`}
              variante="morado"
              icono="flecha"
              cargando={isSubmitting}
              deshabilitado={google.cargando}
              onPress={() => crear()}
              style={{ alignSelf: 'stretch' }}
            />
            <Texto variante="subtitulo">
              {t`¿Ya tienes cuenta?`}{' '}
              <Link href="/iniciar-sesion" replace style={[type.enlace, { fontSize: 14 }]}>
                {t`Inicia sesión`}
              </Link>
            </Texto>
          </View>
        </View>
      </ScrollView>
    </PantallaConEsfera>
  );
}
