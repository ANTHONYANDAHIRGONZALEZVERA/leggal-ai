import { useQuery } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { useDeferredValue, useState } from 'react';
import { FlatList, ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CampoBusqueda } from '@/components/campo-busqueda';
import { EstadoVacio } from '@/components/estado-vacio';
import { HojaOpciones } from '@/components/hoja-opciones';
import { Icono, type NombreIcono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { TituloDestacado } from '@/components/titulo-destacado';
import { useMovimientoReducido } from '@/components/use-movimiento-reducido';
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
import { colors, gradients, motion, spacing } from '@/theme';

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
  const quitarFiltros = () => {
    setBusqueda('');
    setEstado(null);
  };

  return (
    <View style={{ flex: 1, paddingTop: top + spacing.sm, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="dark" />
      <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.sm }}>
        <TituloDestacado texto="Tus" destacado="documentos" variante="tituloBarra" />
      </View>
      {/* Buscar y cómo verlos en una fila; los filtros debajo, con todo el ancho (no se cruzan). */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: spacing.md }}>
        <CampoBusqueda
          valor={busqueda}
          onCambiar={setBusqueda}
          placeholder="Buscar documento"
          accessibilityLabel="Buscar documento"
          style={{ flex: 1, marginHorizontal: 0 }}
        />
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel="Vista"
          style={{ flexDirection: 'row', gap: 2, padding: 4, borderRadius: 16, backgroundColor: '#E8E3F5' }}>
          <BotonVista icono="lista" titulo="Lista" elegido={!cuadricula} onPress={() => setVista('lista')} />
          <BotonVista icono="cuadricula" titulo="Cuadrícula" elegido={cuadricula} onPress={() => setVista('cuadricula')} />
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ gap: 6, paddingHorizontal: spacing.md, paddingTop: spacing.sm }}>
        {FILTROS_DOCUMENTO.map((f) => (
          <ChipFiltro key={f.titulo} texto={f.titulo} elegido={estado === f.estado} onPress={() => setEstado(f.estado)} />
        ))}
      </ScrollView>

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
        contentContainerStyle={{ flexGrow: 1, gap: 10, padding: spacing.md, paddingBottom: 100 }}
        ListEmptyComponent={
          !documentos.data ? (
            <Texto variante="nota">Cargando…</Texto>
          ) : todos.length === 0 ? (
            <EstadoVacio
              tema="documentos"
              texto="Aún no hay"
              destacado="documentos"
              descripcion={puedeSubir ? 'Toca + para subir el primero.' : 'Cuando tu equipo suba uno, aparecerá aquí.'}
            />
          ) : (
            <EstadoVacio
              tema="documentos"
              texto="Ningún documento"
              destacado="coincide"
              descripcion="Prueba con otra búsqueda o filtro."
              accion={{ titulo: 'Quitar filtros', onPress: quitarFiltros }}
            />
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

/** Lo elegido es una capa fija que solo cambia su opacidad (sin repintar el botón). */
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
  const reducido = useMovimientoReducido();
  return (
    <Presionable
      accessibilityRole="radio"
      accessibilityLabel={titulo}
      accessibilityState={{ checked: elegido }}
      onPress={onPress}
      hitSlop={4}
      style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            borderRadius: 12,
            backgroundColor: colors.superficie,
            opacity: elegido ? 1 : 0,
          },
          !reducido && { transitionProperty: 'opacity', transitionDuration: motion.estado, transitionTimingFunction: 'ease-out' },
        ]}
      />
      <Icono nombre={icono} tamano={18} color={elegido ? colors.acento : colors.textoSecundario} />
    </Presionable>
  );
}
