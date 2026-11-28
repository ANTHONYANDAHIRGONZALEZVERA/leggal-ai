import { useQuery } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Aparecer } from '@/components/aparecer';
import { AvisoError } from '@/components/aviso-error';
import { AvisoFlotante } from '@/components/aviso-flotante';
import { Boton } from '@/components/boton';
import { BotonVolver } from '@/components/boton-volver';
import { Texto } from '@/components/texto';
import { TituloDestacado } from '@/components/titulo-destacado';
import { consultarYo } from '@/features/auth/api';
import { type EstadoEmpresa, estadoEmpresa, misEmpresas } from '@/features/espacios/espacios';
import { TarjetaEspacio } from '@/features/espacios/tarjeta-espacio';
import { claveYo, espacioActivo } from '@/features/inicio/espacio';
import { useSesion } from '@/services/sesion';
import { colors, fontFamily, gradients, MARGEN_PANTALLA, spacing } from '@/theme';
import { iniciales } from '@/utils/texto';

const TONOS: Record<EstadoEmpresa, { fondo: string; texto: string }> = {
  'En uso': { fondo: '#ECE7FF', texto: '#4B2FE0' },
  Activa: { fondo: '#DDF4F6', texto: '#0B7A8B' },
  'Solicitud pendiente': { fondo: '#FFF1DC', texto: '#7A4300' },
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
  const [aviso, setAviso] = useState<string | null>(null);
  // React Compiler la memoriza: el aviso no se reinicia en cada render.
  const quitarAviso = () => setAviso(null);
  const inicialesPersona = iniciales(usuario?.nombreVisible ?? usuario?.nombre ?? '');

  return (
    <View style={{ flex: 1, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: top + spacing.xs }}>
        <View style={{ paddingHorizontal: spacing.md }}>
          <BotonVolver respaldo="/mas" />
        </View>
        <View style={{ flex: 1, paddingHorizontal: MARGEN_PANTALLA, gap: 8, paddingTop: spacing.md }}>
          <TituloDestacado texto="Mis" destacado="empresas" />

          <View style={{ gap: 10, paddingTop: 18 }}>
            {yo.isPending && <Texto variante="nota">Cargando tus empresas…</Texto>}
            {empresas.map((empresa, i) => {
              const estado = estadoEmpresa(empresa, activa?.id);
              const tono = TONOS[estado];
              return (
                <Aparecer key={empresa.id} retraso={i * 60}>
                  <View accessible accessibilityLabel={`${empresa.nombre}, ${empresa.tipo === 'personal' ? 'espacio personal' : empresa.rol}. ${estado}.`}>
                    <TarjetaEspacio
                      espacio={empresa}
                      indice={i}
                      inicialesPersona={inicialesPersona}
                      derecha={
                        <View style={{ paddingHorizontal: 10, height: 26, borderRadius: 13, justifyContent: 'center', backgroundColor: tono.fondo }}>
                          <Texto variante="nota" style={{ color: tono.texto, fontFamily: fontFamily.bold, fontSize: 12 }}>
                            {estado}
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
            <AvisoError mensaje={yo.error?.message} />
            <Boton titulo="Unirme a otra empresa" variante="vidrio" onPress={() => setAviso('Unirte a otra empresa llega pronto')} />
            <Boton titulo="Crear empresa" onPress={() => setAviso('Crear otra empresa llega pronto')} />
          </View>
        </View>
      </ScrollView>
      <AvisoFlotante mensaje={aviso} onTerminar={quitarAviso} />
    </View>
  );
}
