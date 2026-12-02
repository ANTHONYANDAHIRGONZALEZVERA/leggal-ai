import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useDeferredValue, useState } from 'react';
import { ScrollView, SectionList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Boton } from '@/components/boton';
import { CampoBusqueda } from '@/components/campo-busqueda';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { ChipFiltro, EncabezadoAdmin } from '@/features/administracion/piezas';
import { CLAVES_ASISTENTE, consultarConversaciones } from '@/features/asistente/api';
import type { ConversacionResumen, TipoConversacion } from '@/features/asistente/contrato';
import { agruparHistorial, cuando, FILTROS_HISTORIAL, TIPOS_CONVERSACION } from '@/features/asistente/historial';
import { colors, fontFamily, gradients, spacing } from '@/theme';

const volver = () => (router.canGoBack() ? router.back() : router.replace('/mas'));

// "Tus conversaciones" (diseño HistorialIA): las de esta persona en esta
// empresa, por día, con búsqueda y filtro. Tocar una la retoma en el chat.
export default function HistorialChats() {
  const { top, bottom } = useSafeAreaInsets();
  const [busqueda, setBusqueda] = useState('');
  const [tipo, setTipo] = useState<TipoConversacion | null>(null);
  const diferida = useDeferredValue(busqueda);
  const consulta = useQuery({ queryKey: CLAVES_ASISTENTE.lista, queryFn: consultarConversaciones });
  const estado = usePantallaDeEstado(consulta, { onVolver: volver });
  if (estado) return estado;

  const grupos = agruparHistorial(consulta.data ?? [], diferida, tipo);

  return (
    <View style={{ flex: 1, paddingTop: top + spacing.xs, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="dark" />
      <EncabezadoAdmin texto="Tus" destacado="conversaciones" respaldo="/mas" />
      <CampoBusqueda
        valor={busqueda}
        onCambiar={setBusqueda}
        placeholder="Buscar en el historial"
        accessibilityLabel="Buscar en el historial"
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ gap: 6, paddingHorizontal: spacing.md, paddingTop: spacing.sm }}>
        {FILTROS_HISTORIAL.map((f) => (
          <ChipFiltro key={f.titulo} texto={f.titulo} elegido={tipo === f.tipo} onPress={() => setTipo(f.tipo)} />
        ))}
      </ScrollView>

      <SectionList
        sections={consulta.data ? grupos : []}
        keyExtractor={(c) => c.id}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingHorizontal: spacing.md, paddingBottom: spacing.lg }}
        renderSectionHeader={({ section }) => (
          <Texto variante="seccion" accessibilityRole="header" style={{ paddingTop: 14, paddingBottom: 6 }}>
            {section.title}
          </Texto>
        )}
        renderItem={({ item }) => <FilaConversacion conversacion={item} />}
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
        ListEmptyComponent={
          <Texto variante="nota" style={{ textAlign: 'center', paddingTop: spacing.xl }}>
            {!consulta.data
              ? 'Cargando…'
              : consulta.data.length === 0
                ? 'Aún no tienes conversaciones.'
                : 'Ninguna conversación coincide.'}
          </Texto>
        }
      />
      <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: bottom + spacing.sm }}>
        <Boton titulo="Nuevo chat" variante="morado" icono="chispa" iconoAlInicio onPress={() => router.push('/chat')} />
      </View>
    </View>
  );
}

function FilaConversacion({ conversacion: c }: { conversacion: ConversacionResumen }) {
  const etiquetas = [c.caso ? `Proceso ${c.caso.numero}` : 'General', TIPOS_CONVERSACION[c.tipo]];
  return (
    <Presionable
      accessibilityLabel={`${c.titulo}, ${cuando(c.actualizadaEn)}, ${etiquetas.join(', ')}`}
      onPress={() => router.push({ pathname: '/chat', params: { id: c.id } })}
      style={{ gap: 6, padding: 14, borderRadius: 18, borderCurve: 'continuous', backgroundColor: colors.superficie }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Texto variante="cuerpo" numberOfLines={1} style={{ flex: 1, fontFamily: fontFamily.bold, fontSize: 14 }}>
          {c.titulo}
        </Texto>
        <Texto variante="nota">{cuando(c.actualizadaEn)}</Texto>
      </View>
      <Texto variante="nota" numberOfLines={1}>
        {c.ultimo}
      </Texto>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {etiquetas.map((e) => (
          <Texto
            key={e}
            variante="nota"
            style={{
              paddingHorizontal: 8,
              paddingVertical: 2,
              borderRadius: 999,
              overflow: 'hidden',
              fontSize: 11,
              backgroundColor: '#EFEBFF',
              color: '#3B23C4',
              fontFamily: fontFamily.bold,
            }}>
            {e}
          </Texto>
        ))}
      </View>
    </Presionable>
  );
}
