import { useQuery } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { useDeferredValue, useState } from 'react';
import { FlatList, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CampoBusqueda } from '@/components/campo-busqueda';
import { HojaOpciones } from '@/components/hoja-opciones';
import { Icono, type NombreIcono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { TituloDestacado } from '@/components/titulo-destacado';
import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { ChipFiltro } from '@/features/administracion/piezas';
import { usePuedeEditar } from '@/features/administracion/use-puede';
import { CLAVES_CASOS, consultarCasos } from '@/features/casos/api';
import { BotonFlotante } from '@/features/casos/piezas';
import { CLAVES_DOCUMENTOS, consultarDocumentos } from '@/features/documentos/api';
import type { EstadoDocumento } from '@/features/documentos/contrato';
import { filtrarDocumentos, FILTROS_DOCUMENTO } from '@/features/documentos/esquemas';
import { FilaDocumento, TarjetaDocumento } from '@/features/documentos/piezas';
import { useSubirDocumento } from '@/features/documentos/use-subir-documento';
import { colors, fontFamily, gradients, spacing } from '@/theme';

type Vista = 'lista' | 'cuadricula';

// "Tus documentos" (diseño DocsBiblioteca): buscar, filtrar por estado del
// análisis, ver en lista o cuadrícula y subir uno nuevo. Lista virtualizada;
// la insignia del tipo es texto (no un ícono de Skia por fila).
export default function Docs() {
  const { top } = useSafeAreaInsets();
  const [busqueda, setBusqueda] = useState('');
  const [estado, setEstado] = useState<EstadoDocumento | null>(null);
  const [vista, setVista] = useState<Vista>('lista');
  const diferida = useDeferredValue(busqueda);
  const puedeSubir = usePuedeEditar('documentos');
  const subir = useSubirDocumento();
  const documentos = useQuery({ queryKey: CLAVES_DOCUMENTOS.lista, queryFn: () => consultarDocumentos() });
  // Para preguntar a qué caso va lo que se sube.
  const casos = useQuery({
    queryKey: CLAVES_CASOS.lista,
    queryFn: consultarCasos,
    enabled: !!subir.archivoSinCaso,
    meta: { accesoPropio: true },
  });
  const pantalla = usePantallaDeEstado(documentos);
  if (pantalla) return pantalla;

  const todos = documentos.data ?? [];
  const lista = filtrarDocumentos(todos, diferida, estado);
  const cuadricula = vista === 'cuadricula';

  return (
    <View style={{ flex: 1, paddingTop: top + spacing.sm, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="dark" />
      <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.sm }}>
        <TituloDestacado texto="Tus" destacado="documentos" variante="tituloBarra" />
      </View>
      <CampoBusqueda
        valor={busqueda}
        onCambiar={setBusqueda}
        placeholder="Buscar documento"
        accessibilityLabel="Buscar documento"
      />

      <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: spacing.sm, paddingRight: spacing.md }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flex: 1 }}
          contentContainerStyle={{ gap: 6, paddingHorizontal: spacing.md }}>
          {FILTROS_DOCUMENTO.map((f) => (
            <ChipFiltro key={f.titulo} texto={f.titulo} elegido={estado === f.estado} onPress={() => setEstado(f.estado)} />
          ))}
        </ScrollView>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel="Vista"
          style={{ flexDirection: 'row', gap: 4, padding: 3, borderRadius: 12, backgroundColor: '#E8E3F5' }}>
          <BotonVista icono="carpeta" titulo="Cuadrícula" elegido={cuadricula} onPress={() => setVista('cuadricula')} />
          <BotonVista icono="documento" titulo="Lista" elegido={!cuadricula} onPress={() => setVista('lista')} />
        </View>
      </View>

      <FlatList
        // Cambiar de columnas pide montar otra lista.
        key={vista}
        numColumns={cuadricula ? 2 : 1}
        data={documentos.data ? lista : []}
        keyExtractor={(d) => d.id}
        renderItem={({ item }) => (cuadricula ? <TarjetaDocumento documento={item} /> : <FilaDocumento documento={item} />)}
        columnWrapperStyle={cuadricula ? { gap: 10 } : undefined}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ gap: 10, padding: spacing.md, paddingBottom: 100 }}
        ListEmptyComponent={
          documentos.data ? (
            <View style={{ alignItems: 'center', gap: 6, paddingTop: spacing.xl }}>
              <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold }}>
                {todos.length === 0 ? 'Aún no hay documentos' : 'Ningún documento coincide'}
              </Texto>
              <Texto variante="nota" style={{ textAlign: 'center' }}>
                {todos.length === 0
                  ? puedeSubir
                    ? 'Sube el primero con el botón +.'
                    : 'Cuando tu equipo suba uno, aparecerá aquí.'
                  : 'Prueba con otra búsqueda o filtro.'}
              </Texto>
            </View>
          ) : (
            <Texto variante="nota">Cargando…</Texto>
          )
        }
      />

      {puedeSubir && (
        <BotonFlotante
          etiqueta={subir.subiendo ? 'Subiendo documento…' : 'Subir documento'}
          onPress={() => !subir.subiendo && void subir.elegir()}
        />
      )}
      <HojaOpciones
        visible={!!subir.archivoSinCaso}
        onCerrar={subir.cancelar}
        opciones={[
          ...(casos.data ?? []).map((c) => ({ titulo: `N.º ${c.numero} · ${c.titulo}`, onPress: () => subir.elegirCaso(c.id) })),
          { titulo: 'Sin caso', onPress: () => subir.elegirCaso(null) },
        ]}
      />
    </View>
  );
}

function BotonVista({
  icono,
  titulo,
  elegido,
  onPress,
}: {
  icono: NombreIcono;
  titulo: string;
  elegido: boolean;
  onPress: () => void;
}) {
  return (
    <Presionable
      accessibilityRole="radio"
      accessibilityLabel={titulo}
      accessibilityState={{ checked: elegido }}
      onPress={onPress}
      hitSlop={4}
      style={{
        width: 36,
        height: 36,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: elegido ? colors.superficie : 'transparent',
      }}>
      <Icono nombre={icono} tamano={16} color={elegido ? colors.acento : colors.textoSecundario} />
    </Presionable>
  );
}
