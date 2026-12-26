import { t } from '@lingui/core/macro';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Alert, FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HojaOpciones } from '@/components/hoja-opciones';
import { Icono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { CLAVES, consultarSolicitudes } from '@/features/administracion/api';
import { ROLES } from '@/features/administracion/catalogo';
import type { SolicitudRecibida } from '@/features/administracion/contrato';
import { AvatarMiembro, EncabezadoAdmin } from '@/features/administracion/piezas';
import { haceCuanto, textoOrigen, textoPendientes } from '@/features/administracion/solicitudes';
import { useAprobarTodas, useDecidirSolicitud } from '@/features/administracion/use-acciones';
import { colors, fontFamily, gradients, spacing } from '@/theme';

type Decidida = 'aprobada' | 'rechazada';

const volver = () => (router.canGoBack() ? router.back() : router.replace('/administrar-empresa'));

// "Solicitudes de acceso" (F37, diseño Solicitudes): quién pidió entrar, por
// dónde (código o dominio) y con qué rol. Aprobar (pudiendo cambiar el rol),
// rechazar o aprobar todas. Cada tarjeta respondida se queda con su sello
// mientras la pantalla está abierta, para ver qué se hizo.
export default function Solicitudes() {
  const { top, bottom } = useSafeAreaInsets();
  const solicitudes = useQuery({ queryKey: CLAVES.solicitudes, queryFn: consultarSolicitudes });
  const [decididas, setDecididas] = useState<Record<string, Decidida>>({});
  const [roles, setRoles] = useState<Record<string, string>>({});
  const [eligiendoRol, setEligiendoRol] = useState<SolicitudRecibida | null>(null);
  const decidir = useDecidirSolicitud();
  const todas = useAprobarTodas();
  const estado = usePantallaDeEstado(solicitudes, { onVolver: volver });
  if (estado) return estado;

  const lista = solicitudes.data ?? [];
  const pendientes = lista.filter((s) => !decididas[s.id]);
  const rolDe = (s: SolicitudRecibida) => ROLES.find((r) => r.clave === roles[s.id]) ?? s.rol;
  const marcar = (ids: string[], como: Decidida) => setDecididas((antes) => ({ ...antes, ...Object.fromEntries(ids.map((id) => [id, como])) }));

  function responder(solicitud: SolicitudRecibida, aprobar: boolean) {
    const rol = rolDe(solicitud);
    decidir.mutate(
      { solicitud, aprobar, rolClave: rol.clave === solicitud.rol.clave ? undefined : rol.clave },
      { onSuccess: () => marcar([solicitud.id], aprobar ? 'aprobada' : 'rechazada') },
    );
  }

  function aprobarTodasConfirmando() {
    const n = pendientes.length;
    Alert.alert(n === 1 ? t`¿Aprobar la solicitud?` : t`¿Aprobar las ${n} solicitudes?`, t`Cada persona entra con el rol de su código.`, [
      { text: t`Cancelar`, style: 'cancel' },
      { text: t`Aprobar todas`, onPress: () => todas.mutate(undefined, { onSuccess: () => marcar(pendientes.map((s) => s.id), 'aprobada') }) },
    ]);
  }

  return (
    <View style={{ flex: 1, paddingTop: top + spacing.xs, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <EncabezadoAdmin texto={t`Solicitudes`} destacado={t`de acceso`} subtitulo={solicitudes.data ? textoPendientes(pendientes.length) : t`Cargando…`} respaldo="/administrar-empresa" />
      {pendientes.length > 1 && (
        <View style={{ alignItems: 'flex-end', paddingHorizontal: spacing.md, paddingBottom: 10 }}>
          <Presionable
            onPress={aprobarTodasConfirmando}
            disabled={todas.isPending}
            style={{ height: 40, paddingHorizontal: 14, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.verdeAzuladoOscuro }}>
            <Icono nombre="check" tamano={14} color={colors.sobreOscuro} />
            <Texto variante="botonPequeno" style={{ color: colors.sobreOscuro, fontSize: 13 }}>
              {todas.isPending ? t`Aprobando…` : t`Aprobar todas`}
            </Texto>
          </Presionable>
        </View>
      )}

      <FlatList
        data={lista}
        keyExtractor={(s) => s.id}
        // Las filas dependen de lo que ya se respondió y del rol elegido.
        extraData={[decididas, roles, decidir.isPending]}
        contentContainerStyle={{ gap: 10, paddingHorizontal: spacing.md, paddingBottom: bottom + spacing.xl }}
        renderItem={({ item }) => (
          <TarjetaSolicitud
            solicitud={item}
            rol={rolDe(item)}
            decidida={decididas[item.id]}
            ocupada={decidir.isPending && decidir.variables.solicitud.id === item.id}
            onCambiarRol={() => setEligiendoRol(item)}
            onResponder={(aprobar) => responder(item, aprobar)}
          />
        )}
        ListEmptyComponent={
          solicitudes.data ? (
            <Texto variante="subtitulo" style={{ textAlign: 'center', paddingTop: spacing.lg }}>
              {t`No hay solicitudes por responder.`}
            </Texto>
          ) : undefined
        }
      />

      <HojaOpciones
        visible={eligiendoRol !== null}
        onCerrar={() => setEligiendoRol(null)}
        titulo={t`Rol al aprobar`}
        opciones={ROLES.map((r) => ({
          titulo: r.nombre,
          elegida: eligiendoRol !== null && r.clave === rolDe(eligiendoRol).clave,
          onPress: () => {
            if (eligiendoRol) setRoles((antes) => ({ ...antes, [eligiendoRol.id]: r.clave }));
            setEligiendoRol(null);
          },
        }))}
      />
    </View>
  );
}

type TarjetaProps = {
  solicitud: SolicitudRecibida;
  rol: { clave: string; nombre: string };
  decidida?: Decidida;
  ocupada: boolean;
  onCambiarRol: () => void;
  onResponder: (aprobar: boolean) => void;
};

function TarjetaSolicitud({ solicitud, rol, decidida, ocupada, onCambiarRol, onResponder }: TarjetaProps) {
  const { persona, origen, creadaEn } = solicitud;
  return (
    <View
      style={{
        gap: 10,
        padding: 14,
        borderRadius: 20,
        borderCurve: 'continuous',
        backgroundColor: colors.superficie,
        boxShadow: '0 12px 30px -24px rgba(60,40,140,0.6)',
        opacity: decidida ? 0.85 : 1,
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <AvatarMiembro nombre={persona.nombre} clave="administrador" />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Texto variante="cuerpo" numberOfLines={1} style={{ fontFamily: fontFamily.bold }}>
            {persona.nombre}
          </Texto>
          <Texto variante="nota" numberOfLines={1}>
            {persona.correo}
          </Texto>
        </View>
        <Texto variante="nota">{haceCuanto(creadaEn)}</Texto>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        <Etiqueta texto={textoOrigen(origen)} />
        {decidida ? (
          <Etiqueta texto={t`Rol: ${rol.nombre}`} />
        ) : (
          <Presionable accessibilityLabel={t`Rol: ${rol.nombre}. Cambiar el rol`} onPress={onCambiarRol} hitSlop={9}>
            <Etiqueta texto={t`Rol: ${rol.nombre}`} cambiable />
          </Presionable>
        )}
      </View>

      {decidida ? (
        <Texto
          variante="botonPequeno"
          accessibilityLiveRegion="polite"
          style={{
            height: 44,
            lineHeight: 44,
            borderRadius: 14,
            overflow: 'hidden',
            textAlign: 'center',
            fontSize: 13,
            backgroundColor: decidida === 'aprobada' ? colors.tonos.turquesa.fondo : colors.tonos.rosa.fondo,
            color: decidida === 'aprobada' ? colors.exito : colors.tonos.rosa.fuerte,
          }}>
          {decidida === 'aprobada' ? t`Aprobado · ya tiene acceso` : t`Rechazado`}
        </Texto>
      ) : (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <BotonDecision titulo={t`Rechazar`} icono="cerrar" fondo={colors.tonos.rosa.fondo} color={colors.tonos.rosa.fuerte} etiqueta={t`Rechazar a ${persona.nombre}`} deshabilitado={ocupada} onPress={() => onResponder(false)} />
          <BotonDecision titulo={t`Aprobar`} icono="check" fondo={colors.verdeAzuladoOscuro} color={colors.sobreOscuro} etiqueta={t`Aprobar a ${persona.nombre}`} deshabilitado={ocupada} onPress={() => onResponder(true)} />
        </View>
      )}
    </View>
  );
}

function Etiqueta({ texto, cambiable }: { texto: string; cambiable?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: 26, paddingHorizontal: 10, borderRadius: 13, backgroundColor: colors.fondo }}>
      <Texto variante="nota" style={{ color: colors.etiqueta, fontFamily: fontFamily.bold }}>
        {texto}
      </Texto>
      {cambiable && <Icono nombre="abajo" tamano={12} color={colors.etiqueta} />}
    </View>
  );
}

type BotonDecisionProps = { titulo: string; icono: 'check' | 'cerrar'; fondo: string; color: string; etiqueta: string; deshabilitado: boolean; onPress: () => void };

function BotonDecision({ titulo, icono, fondo, color, etiqueta, deshabilitado, onPress }: BotonDecisionProps) {
  return (
    <Presionable
      accessibilityLabel={etiqueta}
      disabled={deshabilitado}
      onPress={onPress}
      style={{ flex: 1, height: 44, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: fondo }}>
      <Icono nombre={icono} tamano={14} color={color} />
      <Texto variante="botonPequeno" style={{ color, fontSize: 13 }}>
        {titulo}
      </Texto>
    </Presionable>
  );
}
