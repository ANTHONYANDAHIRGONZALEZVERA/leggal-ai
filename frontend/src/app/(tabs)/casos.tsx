import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useDeferredValue, useState } from 'react';
import { FlatList, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CampoBusqueda } from '@/components/campo-busqueda';
import { EstadoVacio } from '@/components/estado-vacio';
import { HojaOpciones } from '@/components/hoja-opciones';
import { Icono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { TituloDestacado } from '@/components/titulo-destacado';
import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { ChipFiltro } from '@/features/administracion/piezas';
import { usePuedeEditar } from '@/features/administracion/use-puede';
import { CLAVES_CASOS, consultarCasos } from '@/features/casos/api';
import type { EstadoCaso } from '@/features/casos/contrato';
import { filtrarCasos, FILTROS_ESTADO, ORDENES, type Orden } from '@/features/casos/esquemas';
import { BotonFlotante, TarjetaCaso } from '@/features/casos/piezas';
import { useEspacioActivo } from '@/features/inicio/espacio';
import { colors, gradients, spacing } from '@/theme';

// "Tus casos" (diseño CasosLista): buscar por número, cliente o título,
// filtrar por estado y ordenar. La lista es virtualizada (FlatList) y las
// tarjetas no tienen sombras ni animaciones propias: es la pantalla que más
// filas dibuja. "Nuevo caso" solo aparece si su rol puede editar casos.
export default function Casos() {
  const { top } = useSafeAreaInsets();
  const { espacio } = useEspacioActivo();
  const [busqueda, setBusqueda] = useState('');
  const [estado, setEstado] = useState<EstadoCaso | null>(null);
  const [orden, setOrden] = useState<Orden>('recientes');
  const [ordenando, setOrdenando] = useState(false);
  const diferida = useDeferredValue(busqueda);
  const puedeEditar = usePuedeEditar('casos');
  const casos = useQuery({ queryKey: CLAVES_CASOS.lista, queryFn: consultarCasos });
  const pantalla = usePantallaDeEstado(casos);
  if (pantalla) return pantalla;

  const todos = casos.data ?? [];
  const lista = filtrarCasos(todos, diferida, estado, orden);
  const tituloOrden = ORDENES.find((o) => o.valor === orden)?.titulo;
  const quitarFiltros = () => {
    setBusqueda('');
    setEstado(null);
  };

  return (
    <View style={{ flex: 1, paddingTop: top + spacing.sm, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="dark" />
      <View style={{ paddingHorizontal: spacing.lg, gap: 2, paddingBottom: spacing.sm }}>
        <Texto variante="nota" numberOfLines={1}>
          {espacio?.nombre ?? ' '}
        </Texto>
        <TituloDestacado texto="Tus" destacado="casos" variante="tituloBarra" />
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: spacing.md }}>
        <CampoBusqueda
          valor={busqueda}
          onCambiar={setBusqueda}
          placeholder="Buscar por número, cliente…"
          accessibilityLabel="Buscar caso"
          style={{ flex: 1, marginHorizontal: 0 }}
        />
        <Presionable
          accessibilityLabel={`Ordenar: ${tituloOrden}`}
          onPress={() => setOrdenando(true)}
          style={{
            width: 48,
            height: 48,
            borderRadius: 16,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.texto,
          }}>
          <Icono nombre="filtro" tamano={18} color={colors.sobreOscuro} />
        </Presionable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ gap: 6, paddingHorizontal: spacing.md, paddingTop: spacing.sm }}>
        {FILTROS_ESTADO.map((f) => (
          <ChipFiltro key={f.titulo} texto={f.titulo} elegido={estado === f.estado} onPress={() => setEstado(f.estado)} />
        ))}
      </ScrollView>

      <FlatList
        data={casos.data ? lista : []}
        keyExtractor={(c) => c.id}
        renderItem={({ item }) => <TarjetaCaso caso={item} />}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ gap: 10, padding: spacing.md, paddingBottom: 100 }}
        ListHeaderComponent={
          <Texto variante="nota" style={{ paddingBottom: 2 }}>
            {casos.data ? `${lista.length === 1 ? '1 caso' : `${lista.length} casos`} · ${tituloOrden}` : 'Cargando…'}
          </Texto>
        }
        ListEmptyComponent={
          !casos.data ? undefined : todos.length === 0 ? (
            <EstadoVacio
              texto="Aún no tienes"
              destacado="casos"
              descripcion={
                puedeEditar
                  ? 'Crea tu primer proceso y la IA te ayuda a organizarlo.'
                  : 'Cuando tu equipo cree uno, aparecerá aquí.'
              }
              accion={puedeEditar ? { titulo: 'Crear primer caso', onPress: () => router.push('/caso/nuevo') } : undefined}
            />
          ) : (
            <EstadoVacio
              texto="Ningún caso"
              destacado="coincide"
              descripcion={describirFiltro(diferida, estado)}
              accion={{ titulo: 'Quitar filtros', onPress: quitarFiltros }}
            />
          )
        }
      />

      {puedeEditar && <BotonFlotante etiqueta="Nuevo caso" onPress={() => router.push('/caso/nuevo')} />}
      <HojaOpciones
        visible={ordenando}
        onCerrar={() => setOrdenando(false)}
        opciones={ORDENES.map((o) => ({
          titulo: o.titulo,
          onPress: () => {
            setOrden(o.valor);
            setOrdenando(false);
          },
        }))}
      />
    </View>
  );
}

/** Qué filtro dejó la lista vacía, para que se entienda por qué no hay nada. */
function describirFiltro(busqueda: string, estado: EstadoCaso | null) {
  const filtro = estado ? FILTROS_ESTADO.find((f) => f.estado === estado)?.titulo.toLowerCase() : undefined;
  const texto = busqueda.trim();
  if (texto && filtro) return `No hay casos ${filtro} con “${texto}”.`;
  if (texto) return `No hay casos con “${texto}”.`;
  return filtro ? `No hay casos ${filtro} por ahora.` : 'Prueba con otra búsqueda o filtro.';
}
