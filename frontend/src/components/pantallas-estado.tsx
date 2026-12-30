import { t } from '@lingui/core/macro';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { type CSSAnimationKeyframes } from 'react-native-reanimated';

import { colors, fontFamily, gradients, motion, spacing } from '@/theme';

import { Aparecer } from './aparecer';
import { Boton } from './boton';
import { BotonVolver } from './boton-volver';
import { Esfera } from './esfera';
import { Icono } from './icono';
import { PantallaConEsfera } from './pantalla-con-esfera';
import { Texto } from './texto';
import { TituloDestacado } from './titulo-destacado';
import { useEnPausa } from './use-en-pausa';
import { useMovimientoReducido } from './use-movimiento-reducido';

// Estados reutilizables (F26), del diseño SinConexion, Error y Exito: escena
// con la esfera y un ícono, título, descripción y acciones abajo. Todo lo que
// se mueve es CSS (transform u opacidad) en el hilo de UI, y se pausa si la
// pantalla queda detrás.

const ALTO_ESCENA = 260;

// "fade" del diseño: el ícono de sin red late suave.
const latir: CSSAnimationKeyframes = { '0%': { opacity: 1 }, '50%': { opacity: 0.45 }, '100%': { opacity: 1 } };
// "drift": nubes que cruzan la escena.
const cruzar: CSSAnimationKeyframes = { from: { transform: [{ translateX: -120 }] }, to: { transform: [{ translateX: 480 }] } };
// "shake": la esfera tiembla un instante cada 6 s.
const temblar: CSSAnimationKeyframes = {
  '0%': { transform: [{ translateX: 0 }] },
  '90%': { transform: [{ translateX: 0 }] },
  '92%': { transform: [{ translateX: -6 }] },
  '94%': { transform: [{ translateX: 6 }] },
  '96%': { transform: [{ translateX: -4 }] },
  '98%': { transform: [{ translateX: 3 }] },
  '100%': { transform: [{ translateX: 0 }] },
};
// El check aparece creciendo desde un poco más chico (nunca desde 0).
const aparecerCheck: CSSAnimationKeyframes = {
  from: { opacity: 0, transform: [{ scale: 0.6 }] },
  to: { opacity: 1, transform: [{ scale: 1 }] },
};

// "jiggle" del diseño AccesoDenegado: el candado se sacude un instante cada 3,5 s.
const sacudir: CSSAnimationKeyframes = {
  '0%': { transform: [{ rotate: '0deg' }] },
  '84%': { transform: [{ rotate: '0deg' }] },
  '88%': { transform: [{ rotate: '-8deg' }] },
  '92%': { transform: [{ rotate: '7deg' }] },
  '96%': { transform: [{ rotate: '-4deg' }] },
  '100%': { transform: [{ rotate: '0deg' }] },
};

type Escena = 'sinRed' | 'error' | 'exito' | 'sinPermiso';

type BaseProps = {
  escena: Escena;
  titulo: string;
  destacado: string;
  descripcion: string;
  /** Debajo del texto: código de error, detalle de lo que se hizo. */
  extra?: ReactNode;
  acciones: ReactNode;
  onVolver?: () => void;
};

function PantallaEstado({ escena, titulo, destacado, descripcion, extra, acciones, onVolver }: BaseProps) {
  const reducido = useMovimientoReducido();
  const pausada = useEnPausa();
  const anim = (props: object) => (reducido ? {} : ({ ...props, animationPlayState: pausada ? 'paused' : 'running' } as const));

  return (
    <PantallaConEsfera>
      {onVolver && (
        <View style={{ paddingTop: spacing.xs, paddingHorizontal: spacing.md }}>
          <BotonVolver onPress={onVolver} />
        </View>
      )}
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{
          height: ALTO_ESCENA,
          marginTop: onVolver ? 0 : 54,
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        {escena === 'sinRed' &&
          [
            { top: 40, width: 90, duracion: 14000, retraso: 0 },
            { top: 190, width: 60, duracion: 18000, retraso: -6000 },
          ].map((nube) => (
            <Animated.View
              key={nube.top}
              style={[
                {
                  position: 'absolute',
                  left: 0,
                  top: nube.top,
                  width: nube.width,
                  height: 26,
                  borderRadius: 999,
                  backgroundColor: colors.superficieVidrio,
                },
                anim({
                  animationName: cruzar,
                  animationDuration: nube.duracion,
                  animationDelay: nube.retraso,
                  animationIterationCount: 'infinite',
                  animationTimingFunction: 'linear',
                }),
              ]}
            />
          ))}
        <Animated.View
          style={anim(
            escena === 'error'
              ? {
                  animationName: temblar,
                  animationDuration: 6000,
                  animationIterationCount: 'infinite',
                  animationTimingFunction: 'ease-in-out',
                }
              : {},
          )}>
          <Esfera ancho={200} alto={180} ciclo={9000} flotar={escena !== 'error'} />
        </Animated.View>
        {escena === 'sinPermiso' ? (
          <Animated.View
            testID="escena-sinPermiso"
            style={[
              {
                position: 'absolute',
                width: 78,
                height: 78,
                borderRadius: 24,
                borderCurve: 'continuous',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: colors.inverso,
                boxShadow: '0 16px 34px -12px rgba(23,20,46,0.7)',
              },
              anim({
                animationName: sacudir,
                animationDuration: 3500,
                animationIterationCount: 'infinite',
                animationTimingFunction: 'ease-in-out',
              }),
            ]}>
            <Icono nombre="candado" tamano={34} color={colors.sobreOscuro} />
          </Animated.View>
        ) : escena === 'exito' ? (
          <Animated.View
            testID="escena-exito"
            style={[
              {
                position: 'absolute',
                width: 76,
                height: 76,
                borderRadius: 38,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundImage: gradients.botonMorado,
                boxShadow: '0 16px 32px -12px rgba(75,47,224,0.6)',
              },
              !reducido && {
                animationName: aparecerCheck,
                animationDuration: 500,
                animationDelay: 200,
                animationFillMode: 'both',
                animationTimingFunction: motion.curvaSalida,
              },
            ]}>
            <Icono nombre="check" tamano={40} color={colors.sobreOscuro} />
          </Animated.View>
        ) : (
          <Animated.View
            testID={`escena-${escena}`}
            style={[
              { position: 'absolute' },
              escena === 'sinRed' &&
                anim({
                  animationName: latir,
                  animationDuration: 2400,
                  animationIterationCount: 'infinite',
                  animationTimingFunction: 'ease-in-out',
                }),
            ]}>
            <Icono nombre={escena === 'sinRed' ? 'sinRed' : 'alerta'} tamano={52} color={colors.etiqueta} />
          </Animated.View>
        )}
      </View>

      <Aparecer style={{ alignItems: 'center', gap: 8, paddingHorizontal: 28 }}>
        <TituloDestacado texto={titulo} destacado={destacado} style={{ justifyContent: 'center' }} />
        <Texto variante="subtitulo" accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>
          {descripcion}
        </Texto>
      </Aparecer>
      {extra && (
        <Aparecer retraso={100} style={{ paddingHorizontal: 20, paddingTop: 12, alignItems: 'center' }}>
          {extra}
        </Aparecer>
      )}

      <View style={{ flex: 1, minHeight: spacing.lg }} />
      <View style={{ gap: 10, paddingHorizontal: 24, paddingBottom: spacing.xl }}>{acciones}</View>
    </PantallaConEsfera>
  );
}

type ReintentarProps = {
  onReintentar: () => void;
  /** Mientras vuelve a intentar, el botón muestra que está cargando. */
  reintentando?: boolean;
  onVolver?: () => void;
};

/** "Sin conexión": no hay red. Con "Reintentar"; al volver la red, la pantalla que lo usa sigue sola. */
export function PantallaSinConexion({ onReintentar, reintentando, onVolver }: ReintentarProps) {
  return (
    <PantallaEstado
      escena="sinRed"
      titulo={t`Sin`}
      destacado={t`conexión`}
      descripcion={t`Revisa tu internet. Cuando vuelva la red, seguimos donde estabas.`}
      onVolver={onVolver}
      acciones={<Boton titulo={t`Reintentar`} icono="reintentar" iconoAlInicio cargando={reintentando} onPress={onReintentar} />}
    />
  );
}

type ErrorProps = ReintentarProps & {
  /** Código del error para soporte (por ejemplo ERROR_SERVIDOR). */
  codigo?: string;
  onReportar: () => void;
  onIrAlInicio: () => void;
};

/** "Algo salió mal": falló algo que no es la red. Muestra el código para soporte. */
export function PantallaError({ codigo, onReintentar, reintentando, onReportar, onIrAlInicio, onVolver }: ErrorProps) {
  return (
    <PantallaEstado
      escena="error"
      titulo={t`Algo salió`}
      destacado={t`mal`}
      descripcion={t`No pudimos completar la acción. Tu información está a salvo; intenta de nuevo.`}
      onVolver={onVolver}
      extra={
        codigo ? (
          <Texto
            variante="nota"
            selectable
            style={{
              paddingVertical: 6,
              paddingHorizontal: 12,
              borderRadius: 10,
              overflow: 'hidden',
              backgroundColor: colors.superficieSuave,
              color: colors.etiqueta,
              fontFamily: fontFamily.semibold,
              fontVariant: ['tabular-nums'],
            }}>{t`Código: ${codigo}`}</Texto>
        ) : undefined
      }
      acciones={
        <>
          <Boton titulo={t`Reintentar`} icono="reintentar" iconoAlInicio cargando={reintentando} onPress={onReintentar} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Boton titulo={t`Reportar problema`} variante="blanco" onPress={onReportar} style={{ flex: 1 }} />
            <Boton titulo={t`Ir al inicio`} variante="blanco" onPress={onIrAlInicio} style={{ flex: 1 }} />
          </View>
        </>
      }
    />
  );
}

type ConfirmacionProps = {
  titulo: string;
  destacado: string;
  descripcion: string;
  /** Resumen de lo que se hizo: etiqueta y valor por fila. */
  detalles?: { etiqueta: string; valor: string }[];
  accion: { titulo: string; onPress: () => void };
  secundaria?: { titulo: string; onPress: () => void };
};

/** Confirmación de que una acción salió bien ("Caso creado"), con su resumen. */
export function PantallaConfirmacion({ titulo, destacado, descripcion, detalles, accion, secundaria }: ConfirmacionProps) {
  return (
    <PantallaEstado
      escena="exito"
      titulo={titulo}
      destacado={destacado}
      descripcion={descripcion}
      extra={
        detalles?.length ? (
          <View
            style={{
              alignSelf: 'stretch',
              paddingHorizontal: 18,
              paddingVertical: 6,
              borderRadius: 22,
              backgroundColor: colors.superficie,
            }}>
            {detalles.map(({ etiqueta, valor }, i) => (
              <View
                key={etiqueta}
                accessible
                accessibilityLabel={`${etiqueta}: ${valor}`}
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  gap: 12,
                  paddingVertical: 12,
                  borderBottomWidth: i < detalles.length - 1 ? 1 : 0,
                  borderBottomColor: colors.borde,
                }}>
                <Texto variante="nota">{etiqueta}</Texto>
                <Texto
                  variante="nota"
                  style={{ flexShrink: 1, color: colors.texto, fontFamily: fontFamily.bold, textAlign: 'right' }}>
                  {valor}
                </Texto>
              </View>
            ))}
          </View>
        ) : undefined
      }
      acciones={
        <>
          <Boton titulo={accion.titulo} icono="flecha" onPress={accion.onPress} />
          {secundaria && <Boton titulo={secundaria.titulo} variante="texto" onPress={secundaria.onPress} />}
        </>
      }
    />
  );
}

type SinPermisoProps = {
  /** Empresa activa: "restringido para tu rol en ACCONS S.A.S.". */
  empresa?: string;
  /** Su rol y lo que sí puede hacer; vacío mientras carga. */
  rol?: string;
  permisos?: { clave: string; texto: string; puede: boolean }[];
  onSolicitar: () => void;
  onVolver: () => void;
};

/** "No tienes permiso" (F40): el rol de la persona y lo que sí puede hacer con él. */
export function PantallaSinPermiso({ empresa, rol, permisos = [], onSolicitar, onVolver }: SinPermisoProps) {
  return (
    <PantallaEstado
      escena="sinPermiso"
      titulo={t`No tienes`}
      destacado={t`permiso`}
      descripcion={
        empresa ? t`Este contenido está restringido para tu rol en ${empresa}.` : t`Este contenido está restringido para tu rol.`
      }
      onVolver={onVolver}
      extra={
        rol ? (
          <View
            style={{
              alignSelf: 'stretch',
              gap: 10,
              padding: 16,
              borderRadius: 22,
              borderCurve: 'continuous',
              backgroundColor: colors.superficie,
            }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Texto variante="nota" style={{ fontFamily: fontFamily.extrabold, letterSpacing: 0.7, textTransform: 'uppercase' }}>
                {t`Tu rol`}
              </Texto>
              <Texto
                variante="nota"
                style={{
                  paddingVertical: 4,
                  paddingHorizontal: 10,
                  borderRadius: 999,
                  overflow: 'hidden',
                  backgroundColor: colors.tonos.turquesa.fondo,
                  color: colors.exito,
                  fontFamily: fontFamily.bold,
                }}>
                {rol}
              </Texto>
            </View>
            {permisos.map(({ clave, texto, puede }) => (
              <View
                key={clave}
                accessible
                accessibilityLabel={puede ? texto : t`Sin acceso: ${texto}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Icono
                  nombre={puede ? 'check' : 'cerrar'}
                  tamano={14}
                  color={puede ? colors.verdeAzulado : colors.textoSecundario}
                />
                <Texto
                  variante="cuerpo"
                  style={{
                    fontSize: 14,
                    color: puede ? colors.texto : colors.textoSecundario,
                    textDecorationLine: puede ? 'none' : 'line-through',
                  }}>
                  {texto}
                </Texto>
              </View>
            ))}
          </View>
        ) : undefined
      }
      acciones={
        <>
          <Boton titulo={t`Solicitar acceso al administrador`} onPress={onSolicitar} />
          <Boton titulo={t`Volver`} variante="texto" onPress={onVolver} />
        </>
      }
    />
  );
}
