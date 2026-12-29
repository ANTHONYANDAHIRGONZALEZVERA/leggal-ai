import { t } from '@lingui/core/macro';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useRef } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { ScrollView, View, type TextInputInstance } from 'react-native';

import { Anillo } from '@/components/anillo';
import { Aparecer } from '@/components/aparecer';
import { AvisoError } from '@/components/aviso-error';
import { Boton } from '@/components/boton';
import { CampoTexto } from '@/components/campo-texto';
import { Esfera } from '@/components/esfera';
import { Ondas } from '@/components/ondas';
import { PantallaConEsfera } from '@/components/pantalla-con-esfera';
import { Presionable } from '@/components/presionable';
import { SeparadorTexto } from '@/components/separador-texto';
import { Texto } from '@/components/texto';
import { TituloDestacado } from '@/components/titulo-destacado';
import { AccesoRapidoDev } from '@/features/auth/acceso-rapido-dev';
import { iniciarSesion } from '@/features/auth/api';
import { esquemaInicioSesion, type DatosInicioSesion } from '@/features/auth/esquemas';
import { useEntrarConGoogle } from '@/features/auth/use-entrar-con-google';
import { useEnvioSesion } from '@/features/auth/use-envio-sesion';
import { gradients, MARGEN_PANTALLA, spacing, type } from '@/theme';

const ALTO_ESCENA = 230;

// "Bienvenido de nuevo" del diseño. El botón de Facebook queda fuera en la beta.
export default function IniciarSesion() {
  const campoContrasena = useRef<TextInputInstance>(null);
  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<DatosInicioSesion>({
    resolver: zodResolver(esquemaInicioSesion),
    defaultValues: { correo: '', contrasena: '' },
  });

  const { enviar, errorGeneral } = useEnvioSesion({
    peticion: iniciarSesion,
    setError,
    campos: ['correo', 'contrasena'],
  });
  const entrar = handleSubmit(enviar);
  const google = useEntrarConGoogle();

  return (
    <PantallaConEsfera>
      <StatusBar style="auto" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ flexGrow: 1 }}>
        {/* Escena superior del diseño: anillo y esfera flotando sobre ondas que
            se desvanecen hacia el fondo. Se desplaza junto con el formulario. */}
        <View style={{ height: ALTO_ESCENA, overflow: 'hidden' }}>
          <Anillo ancho={200} alto={130} style={{ position: 'absolute', left: -50, top: 70 }} />
          <Esfera ancho={200} alto={150} ciclo={13000} flotar style={{ position: 'absolute', right: 20, top: 36 }} />
          <Ondas juego="acceso" style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }} />
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 80, backgroundImage: gradients.desvanecer }} />
        </View>

        <View style={{ flex: 1, paddingHorizontal: MARGEN_PANTALLA }}>
          <Aparecer style={{ gap: 6 }}>
            <TituloDestacado texto={t`Bienvenido`} destacado={t`de nuevo`} />
            <Texto variante="subtitulo">{t`Inicia sesión para continuar con tus casos.`}</Texto>
          </Aparecer>

          <Aparecer retraso={100} style={{ paddingTop: 22, gap: spacing.md }}>
            {/* F29: si el correo no tiene cuenta, pide los Términos y la crea. */}
            <Boton
              titulo={t`Google`}
              variante="google"
              cargando={google.cargando}
              deshabilitado={isSubmitting}
              onPress={() => void google.entrar()}
            />
            <SeparadorTexto texto={t`o con tu correo`} />
          </Aparecer>

          <Aparecer retraso={200} style={{ paddingTop: spacing.md, gap: 14 }}>
            <Controller
              control={control}
              name="correo"
              render={({ field: { onChange, onBlur, value } }) => (
                <CampoTexto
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
                <CampoTexto
                  ref={campoContrasena}
                  etiqueta={t`Contraseña`}
                  placeholder="••••••••"
                  secureTextEntry
                  autoComplete="current-password"
                  textContentType="password"
                  returnKeyType="go"
                  onSubmitEditing={() => entrar()}
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.contrasena?.message}
                />
              )}
            />
            <Presionable
              accessibilityRole="link"
              hitSlop={12}
              style={{ alignSelf: 'flex-end' }}
              onPress={() => router.push('/recuperar-contrasena')}>
              <Texto variante="enlace">{t`¿Olvidaste tu contraseña?`}</Texto>
            </Presionable>
          </Aparecer>

          <View style={{ flex: 1, minHeight: spacing.xxl }} />

          <View style={{ alignItems: 'center', gap: 14, paddingBottom: spacing.xl }}>
            <AvisoError mensaje={google.error ?? errorGeneral} />
            <Boton
              titulo={t`Iniciar sesión`}
              icono="flecha"
              cargando={isSubmitting}
              deshabilitado={google.cargando}
              onPress={() => entrar()}
              style={{ alignSelf: 'stretch' }}
            />
            <Texto variante="subtitulo">
              {t`¿No tienes cuenta?`}{' '}
              <Link href="/registro" style={[type.enlace, { fontSize: 14 }]}>
                {t`Crear cuenta`}
              </Link>
            </Texto>
            <AccesoRapidoDev />
          </View>
        </View>
      </ScrollView>
    </PantallaConEsfera>
  );
}
