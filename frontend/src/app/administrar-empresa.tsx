import { t } from '@lingui/core/macro';
import { useQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ScrollView, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Aparecer } from '@/components/aparecer';
import { Icono, type NombreIcono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { CLAVES, consultarResumen } from '@/features/administracion/api';
import type { ResumenEmpresa } from '@/features/administracion/contrato';
import { EncabezadoAdmin, GrupoFilas, Seccion, SEPARADOR_FILA } from '@/features/administracion/piezas';
import { avisar } from '@/services/avisos';
import { colors, fontFamily, gradients, spacing } from '@/theme';

type Mosaico = { titulo: string; icono: NombreIcono; color: string; fondo: string; detalle?: string; insignia?: number; ir?: Href };

const volver = () => (router.canGoBack() ? router.back() : router.replace('/mas'));

// "Administrar empresa" (F35, diseño EmpresaDatos): datos de la empresa, el
// código para invitar y la cuadrícula de administración con sus contadores.
// El logo y el dominio verificado llegan después (plan, F35).
export default function AdministrarEmpresa() {
  const { top } = useSafeAreaInsets();
  const resumen = useQuery({ queryKey: CLAVES.resumen, queryFn: consultarResumen });
  const estado = usePantallaDeEstado(resumen, { onVolver: volver });
  if (estado) return estado;
  const datos = resumen.data;

  const mosaicos: Mosaico[] = [
    { titulo: t`Miembros`, icono: 'personas', color: colors.acento, fondo: colors.tonos.violeta.fondo, detalle: datos && t`${datos.contadores.miembros} activos`, ir: '/miembros' },
    { titulo: t`Solicitudes`, icono: 'sobre', color: colors.tonos.rosa.color, fondo: colors.tonos.rosa.fondo, insignia: datos?.contadores.solicitudesPendientes, ir: '/solicitudes' },
    { titulo: t`Permisos`, icono: 'escudo', color: colors.tonos.ambar.color, fondo: colors.tonos.ambar.fondo, ir: '/permisos' },
    { titulo: t`Validación IA`, icono: 'chispa', color: colors.acento, fondo: colors.tonos.violeta.fondo, ir: '/revision' },
    { titulo: t`Auditoría`, icono: 'reloj', color: colors.tonos.azul.color, fondo: colors.tonos.azul.fondo, ir: '/auditoria' },
    { titulo: t`Plan`, icono: 'documento', color: colors.etiqueta, fondo: colors.superficieSuave },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <ScrollView contentContainerStyle={{ paddingTop: top + spacing.xs, paddingBottom: spacing.xl }}>
        <EncabezadoAdmin texto={t`Administrar`} destacado={t`empresa`} respaldo="/mas" />
        {!datos ? (
          <Texto variante="nota" style={{ paddingHorizontal: spacing.lg }}>
            {t`Cargando tu empresa…`}
          </Texto>
        ) : (
          <>
            <Aparecer>
              <Portada datos={datos} />
            </Aparecer>
            <Aparecer retraso={60} style={{ paddingTop: 14 }}>
              <GrupoFilas>
                <Fila etiqueta={t`Razón social`} valor={datos.empresa.razonSocial} />
                <Fila etiqueta="RUC" valor={datos.empresa.ruc || t`Sin registrar`} separada />
              </GrupoFilas>
            </Aparecer>
            <Aparecer retraso={120}>
              <Seccion>{t`Código de invitación`}</Seccion>
              <TarjetaCodigo empresa={datos.empresa.razonSocial} invitacion={datos.invitacion} />
            </Aparecer>
          </>
        )}

        <Seccion>{t`Administración`}</Seccion>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: spacing.md }}>
          {mosaicos.map((m, i) => (
            <Aparecer key={m.titulo} retraso={160 + i * 50} style={{ flexBasis: '30%', flexGrow: 1 }}>
              <MosaicoAdmin {...m} />
            </Aparecer>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

/** Tarjeta oscura con el nombre, el RUC y el plan. */
function Portada({ datos }: { datos: ResumenEmpresa }) {
  const { razonSocial, ruc, verificada, plan } = datos.empresa;
  return (
    <View
      style={{
        marginHorizontal: spacing.md,
        padding: spacing.md,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        borderRadius: 26,
        borderCurve: 'continuous',
        backgroundColor: colors.inverso,
      }}>
      <View
        style={{
          width: 54,
          height: 54,
          borderRadius: 22,
          backgroundImage: 'radial-gradient(120% 90% at 30% 22%, #ffffff 0%, #d9d4ee 20%, #7d76a8 42%, #e9e6f6 56%, #4a4478 76%, #b7b0d8 94%)',
        }}
      />
      <View style={{ flex: 1, gap: 2 }}>
        <Texto variante="cuerpo" numberOfLines={2} style={{ color: colors.sobreOscuro, fontFamily: fontFamily.extrabold, fontSize: 17 }}>
          {razonSocial}
        </Texto>
        <Texto variante="nota" style={{ color: colors.sobreOscuroSuave }}>
          {[ruc && `RUC ${ruc}`, verificada ? t`Verificada` : t`Sin verificar`].filter(Boolean).join(' · ')}
        </Texto>
      </View>
      <Presionable
        accessibilityLabel={t`Plan ${plan}`}
        onPress={() => avisar(t`Ver y cambiar el plan llega pronto`)}
        style={{ height: 30, paddingHorizontal: 12, borderRadius: 15, justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.14)' }}>
        <Texto variante="nota" style={{ color: colors.sobreOscuro, fontFamily: fontFamily.bold }}>{t`Plan ${plan}`}</Texto>
      </Presionable>
    </View>
  );
}

function Fila({ etiqueta, valor, separada }: { etiqueta: string; valor: string; separada?: boolean }) {
  return (
    <View accessible accessibilityLabel={`${etiqueta}: ${valor}`} style={[{ minHeight: 56, paddingHorizontal: 14, paddingVertical: 10, justifyContent: 'center' }, separada && SEPARADOR_FILA]}>
      <Texto variante="nota" style={{ fontFamily: fontFamily.bold }}>
        {etiqueta}
      </Texto>
      <Texto variante="cuerpo" selectable style={{ fontFamily: fontFamily.bold, fontSize: 14 }}>
        {valor}
      </Texto>
    </View>
  );
}

/** El código que el administrador comparte para que otros se unan (lo canjean en "Conéctate a tu empresa"). */
function TarjetaCodigo({ empresa, invitacion }: { empresa: string; invitacion: ResumenEmpresa['invitacion'] }) {
  if (!invitacion) {
    return (
      <View style={{ marginHorizontal: spacing.md, padding: 14, borderRadius: 18, backgroundColor: colors.superficie }}>
        <Texto variante="subtitulo">{t`Tu empresa aún no tiene un código. Crear códigos llega pronto.`}</Texto>
      </View>
    );
  }
  const { codigo, rol, requiereAprobacion } = invitacion;
  const compartir = () => void Share.share({ message: t`Únete a ${empresa} en Leggal AI con el código ${codigo}.` });
  return (
    <View
      style={{
        marginHorizontal: spacing.md,
        padding: 14,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        borderRadius: 18,
        borderCurve: 'continuous',
        backgroundColor: colors.superficie,
        boxShadow: '0 12px 30px -24px rgba(60,40,140,0.6)',
      }}>
      <View style={{ flex: 1, gap: 4 }}>
        <Texto
          variante="titulo"
          selectable
          accessibilityLabel={t`Código ${codigo.split('').join(' ')}`}
          style={{ fontSize: 26, lineHeight: 32, letterSpacing: 3, fontVariant: ['tabular-nums'] }}>
          {codigo}
        </Texto>
        <Texto variante="nota">
          {t`Entran como`}{' '}{rol.nombre}
          {requiereAprobacion ? t` · tú apruebas cada solicitud` : t` · sin aprobación`}
        </Texto>
      </View>
      <Presionable
        accessibilityLabel={t`Compartir el código`}
        onPress={compartir}
        style={{ height: 44, paddingHorizontal: 16, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.inverso }}>
        <Icono nombre="flecha" tamano={14} color={colors.sobreOscuro} />
        <Texto variante="botonPequeno" style={{ color: colors.sobreOscuro }}>
          {t`Compartir`}
        </Texto>
      </Presionable>
    </View>
  );
}

function MosaicoAdmin({ titulo, icono, color, fondo, detalle, insignia, ir }: Mosaico) {
  const pendientes = insignia ? `, ${insignia === 1 ? t`1 pendiente` : t`${insignia} pendientes`}` : '';
  return (
    <Presionable
      accessibilityLabel={`${titulo}${detalle ? `, ${detalle}` : ''}${pendientes}`}
      onPress={() => (ir ? router.push(ir) : avisar(t`${titulo}: llega pronto`))}
      style={{
        minHeight: 92,
        padding: 12,
        gap: 8,
        borderRadius: 18,
        borderCurve: 'continuous',
        borderWidth: 1.5,
        borderColor: colors.superficie,
        backgroundColor: colors.superficieVidrio,
      }}>
      <View style={{ width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: fondo }}>
        <Icono nombre={icono} tamano={18} color={color} />
      </View>
      <View>
        <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold, fontSize: 13, lineHeight: 16 }}>
          {titulo}
        </Texto>
        {detalle && <Texto variante="nota">{detalle}</Texto>}
      </View>
      {!!insignia && (
        <View
          style={{
            position: 'absolute',
            right: 10,
            top: 10,
            minWidth: 22,
            height: 22,
            paddingHorizontal: 6,
            borderRadius: 11,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.tonos.rosa.color,
          }}>
          <Texto variante="nota" style={{ color: colors.sobreOscuro, fontFamily: fontFamily.extrabold, fontSize: 11 }}>
            {insignia}
          </Texto>
        </View>
      )}
    </Presionable>
  );
}
