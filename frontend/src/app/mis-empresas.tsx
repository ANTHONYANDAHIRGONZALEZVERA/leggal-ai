import { t } from '@lingui/core/macro';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Aparecer } from '@/components/aparecer';
import { Boton } from '@/components/boton';
import { BotonVolver } from '@/components/boton-volver';
import { Texto } from '@/components/texto';
import { TituloDestacado } from '@/components/titulo-destacado';
import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { consultarYo } from '@/features/auth/api';
import { type EstadoEmpresa, estadoEmpresa, misEmpresas, TITULO_ESTADO_EMPRESA } from '@/features/espacios/espacios';
import { TarjetaEspacio } from '@/features/espacios/tarjeta-espacio';
import { claveYo, espacioActivo } from '@/features/inicio/espacio';
import { avisar } from '@/services/avisos';
import { useSesion } from '@/services/sesion';
import { colors, fontFamily, gradients, MARGEN_PANTALLA, spacing } from '@/theme';
import { iniciales } from '@/utils/texto';

const TONOS: Record<EstadoEmpresa, { fondo: string; texto: string }> = {
  'En uso': colors.tonos.violeta,
  Activa: colors.tonos.turquesa,
  'Solicitud pendiente': colors.tonos.ambar,
};

// "Mis empresas" (F38): todas sus empresas con su estado (en uso, activa o
// solicitud pendiente) y su espacio personal al final. Salir de una empresa,
// unirse a otra o crear una llegan después (necesitan su API).
export default function MisEmpresas() {
  const { top } = useSafeAreaInsets();
  const usuario = useSesion((s) => s.usuario);
  const yo = useQuery({ queryKey: claveYo, queryFn: consultarYo, staleTime: 60_000 });
  const empresas = yo.data ? misEmpresas(yo.data.empresas) : [];
  const activa = yo.data ? espacioActivo(yo.data) : null;
  const inicialesPersona = iniciales(usuario?.nombreVisible ?? usuario?.nombre ?? '');
  // Sin sus empresas no hay nada que mostrar: "Sin conexión" o "Algo salió mal".
  const estado = usePantallaDeEstado(yo, { onVolver: () => (router.canGoBack() ? router.back() : router.replace('/mas')) });
  if (estado) return estado;

  return (
    <View style={{ flex: 1, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: top + spacing.xs }}>
        <View style={{ paddingHorizontal: spacing.md }}>
          <BotonVolver respaldo="/mas" />
        </View>
        <View style={{ flex: 1, paddingHorizontal: MARGEN_PANTALLA, gap: 8, paddingTop: spacing.md }}>
          <TituloDestacado texto={t`Mis`} destacado={t`empresas`} />

          <View style={{ gap: 10, paddingTop: 18 }}>
            {yo.isPending && <Texto variante="nota">{t`Cargando tus empresas…`}</Texto>}
            {empresas.map((empresa, i) => {
              const estado = estadoEmpresa(empresa, activa?.id);
              const tono = TONOS[estado];
              return (
                <Aparecer key={empresa.id} retraso={i * 60}>
                  <View accessible accessibilityLabel={`${empresa.nombre}, ${empresa.tipo === 'personal' ? t`espacio personal` : empresa.rol}. ${TITULO_ESTADO_EMPRESA[estado]}.`}>
                    <TarjetaEspacio
                      espacio={empresa}
                      indice={i}
                      inicialesPersona={inicialesPersona}
                      derecha={
                        <View style={{ paddingHorizontal: 10, height: 26, borderRadius: 13, justifyContent: 'center', backgroundColor: tono.fondo }}>
                          <Texto variante="nota" style={{ color: tono.texto, fontFamily: fontFamily.bold, fontSize: 12 }}>
                            {TITULO_ESTADO_EMPRESA[estado]}
                          </Texto>
                        </View>
                      }
                    />
                  </View>
                </Aparecer>
              );
            })}
          </View>

          <View style={{ flex: 1, minHeight: spacing.xl }} />
          <View style={{ gap: 12, paddingBottom: spacing.xl }}>
            <Boton titulo={t`Unirme a otra empresa`} variante="vidrio" onPress={() => avisar(t`Unirte a otra empresa llega pronto`)} />
            <Boton titulo={t`Crear empresa`} onPress={() => avisar(t`Crear otra empresa llega pronto`)} />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
