import { t } from '@lingui/core/macro';
import { useMutation, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Aparecer } from '@/components/aparecer';
import { AvisoError } from '@/components/aviso-error';
import { Boton } from '@/components/boton';
import { CampoTexto } from '@/components/campo-texto';
import { FilaInterruptor, FilaValor } from '@/components/filas';
import { Icono } from '@/components/icono';
import { Texto } from '@/components/texto';
import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { EncabezadoAdmin, GrupoFilas, Seccion } from '@/features/administracion/piezas';
import { avisarFallo } from '@/features/administracion/use-acciones';
import { CLAVES_CUENTA, consultarConsentimientos, eliminarCuenta, exportarDatos } from '@/features/cuenta/api';
import { PALABRA_ELIMINAR } from '@/features/cuenta/contrato';
import { useGuardarConsentimientos } from '@/features/cuenta/use-cuenta';
import { ErrorApi } from '@/services/api/errores';
import { avisar } from '@/services/avisos';
import { useSesion } from '@/services/sesion';
import { colors, fontFamily, gradients, spacing } from '@/theme';

const volver = () => (router.canGoBack() ? router.back() : router.replace('/mas'));

// "Privacidad y datos" (diseño Privacidad). Los derechos de la LOPDP: decidir
// qué consentimientos da (se guardan al tocarlos), llevarse sus datos y
// eliminar su cuenta. Eliminar pide escribir ELIMINAR, y el servidor no lo
// deja si es el único Administrador de una empresa.
export default function Privacidad() {
  const { top, bottom } = useSafeAreaInsets();
  const consulta = useQuery({ queryKey: CLAVES_CUENTA.consentimientos, queryFn: consultarConsentimientos });
  const guardar = useGuardarConsentimientos();
  const exportar = useMutation({ mutationFn: exportarDatos, onError: avisarFallo });
  const [eliminando, setEliminando] = useState(false);
  const [palabra, setPalabra] = useState('');
  const eliminar = useMutation({
    mutationFn: eliminarCuenta,
    onSuccess: () => {
      // La cuenta ya no existe: la app vuelve al inicio de sesión. Al cerrar la
      // sesión, vaciarAlCambiarDeCuenta borra la caché, las búsquedas y el
      // historial del asistente.
      useSesion.getState().cerrar();
      avisar(t`Tu cuenta se eliminó`, 'exito');
    },
  });
  const estado = usePantallaDeEstado(consulta, { onVolver: volver });
  if (estado) return estado;
  const c = consulta.data;
  const confirmada = palabra.trim() === PALABRA_ELIMINAR;
  const errorEliminar =
    eliminar.error instanceof ErrorApi && eliminar.error.codigo === 'ULTIMO_ADMINISTRADOR'
      ? t`Eres el único Administrador de una empresa. Pasa la administración a otra persona (Miembros › Cambiar rol) antes de eliminar tu cuenta.`
      : eliminar.error instanceof Error
        ? eliminar.error.message
        : undefined;

  return (
    <View style={{ flex: 1, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingTop: top + spacing.xs, paddingBottom: bottom + spacing.xl }}>
        <EncabezadoAdmin texto={t`Privacidad`} destacado={t`y datos`} respaldo="/mas" />

        <Aparecer style={{ paddingHorizontal: spacing.md, paddingTop: spacing.xs }}>
          <View
            style={{
              gap: 8,
              padding: 18,
              borderRadius: 22,
              borderCurve: 'continuous',
              backgroundColor: colors.inverso,
              backgroundImage: gradients.fondoOscuro,
            }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Icono nombre="escudo" tamano={20} color={colors.splash.acento} />
              <Texto
                variante="cuerpo"
                accessibilityRole="header"
                style={{ color: colors.sobreOscuro, fontFamily: fontFamily.bold }}>
                {t`Tus derechos`}
              </Texto>
            </View>
            <Texto variante="nota" style={{ color: colors.splash.texto }}>
              {t`Ley Orgánica de Protección de Datos Personales: puedes ver, corregir, llevarte y eliminar tus datos, y retirar tu consentimiento cuando quieras.`}
            </Texto>
          </View>
        </Aparecer>

        {c && (
          <Aparecer retraso={60}>
            <Seccion>{t`Consentimientos`}</Seccion>
            <GrupoFilas>
              <FilaInterruptor
                titulo={t`IA con mis documentos`}
                detalle={t`Si lo apagas, la IA no analiza tus documentos ni responde sobre ellos`}
                activo={c.iaConDocumentos}
                onCambiar={(iaConDocumentos) => guardar.mutate({ iaConDocumentos })}
              />
              <FilaInterruptor
                separada
                titulo={t`Novedades por correo`}
                detalle={t`Funciones nuevas, una vez al mes como máximo`}
                activo={c.novedadesCorreo}
                onCambiar={(novedadesCorreo) => guardar.mutate({ novedadesCorreo })}
              />
            </GrupoFilas>
          </Aparecer>
        )}

        <Aparecer retraso={120}>
          <Seccion>{t`Tus datos`}</Seccion>
          <GrupoFilas>
            <FilaValor
              titulo={t`Descargar mis datos`}
              detalle={
                exportar.isSuccess
                  ? t`Listo. Te enviamos el enlace de descarga a tu correo.`
                  : t`Perfil, casos y documentos en un archivo`
              }
              valor={exportar.isPending ? t`Preparando…` : exportar.isSuccess ? t`Enviado` : t`Pedir`}
              accessibilityLabel={exportar.isSuccess ? t`Descargar mis datos: enlace enviado a tu correo` : t`Descargar mis datos`}
              onPress={() => !exportar.isPending && exportar.mutate()}
            />
            <FilaValor
              separada
              titulo={t`Ver política de privacidad`}
              valor={t`Abrir`}
              onPress={() => router.push({ pathname: '/terminos', params: { pestana: 'privacidad' } })}
            />
          </GrupoFilas>
        </Aparecer>

        <Aparecer retraso={180}>
          <Seccion>{t`Zona de riesgo`}</Seccion>
          <View
            style={{
              marginHorizontal: spacing.md,
              gap: 12,
              padding: 16,
              borderRadius: 18,
              borderCurve: 'continuous',
              borderWidth: 1.5,
              borderColor: colors.tonos.rosa.borde,
              backgroundColor: colors.superficie,
            }}>
            <Texto variante="nota">
              {t`Eliminar tu cuenta te quita el acceso a todas tus empresas. Los registros de auditoría de cada empresa se conservan según su política.`}
            </Texto>
            {!eliminando ? (
              <Boton
                titulo={t`Eliminar mi cuenta`}
                variante="bordePeligro"
                icono="papelera"
                iconoAlInicio
                onPress={() => setEliminando(true)}
              />
            ) : (
              <View style={{ gap: 10 }}>
                <CampoTexto
                  etiqueta={t`Escribe ${PALABRA_ELIMINAR} para confirmar`}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  value={palabra}
                  onChangeText={setPalabra}
                />
                <AvisoError mensaje={errorEliminar} />
                <Boton
                  titulo={t`Eliminar definitivamente`}
                  deshabilitado={!confirmada}
                  cargando={eliminar.isPending}
                  variante="peligro"
                  onPress={() => eliminar.mutate()}
                />
                <Boton
                  titulo={t`Cancelar`}
                  variante="blanco"
                  onPress={() => {
                    setEliminando(false);
                    setPalabra('');
                    eliminar.reset();
                  }}
                />
              </View>
            )}
          </View>
        </Aparecer>
      </ScrollView>
    </View>
  );
}
