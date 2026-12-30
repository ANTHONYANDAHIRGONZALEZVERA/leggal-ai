import { t } from '@lingui/core/macro';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useDeferredValue, useState } from 'react';
import { SectionList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CampoBusqueda } from '@/components/campo-busqueda';
import { Presionable } from '@/components/presionable';
import { SelectorPestanas } from '@/components/selector-pestanas';
import { Texto } from '@/components/texto';
import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { EncabezadoAdmin } from '@/features/administracion/piezas';
import { usePuedeEditar } from '@/features/administracion/use-puede';
import { BotonFlotante } from '@/features/casos/piezas';
import { CLAVES_CLIENTES, consultarClientes } from '@/features/clientes/api';
import type { ClienteResumen, TipoCliente } from '@/features/clientes/contrato';
import { agruparPorLetra, filtrarClientes, textoCasos } from '@/features/clientes/esquemas';
import { CuadroIniciales } from '@/features/clientes/piezas';
import { colors, fontFamily, gradients, spacing } from '@/theme';

const PESTANAS = [
  { valor: 'persona', get titulo() { return t`Personas`; } },
  { valor: 'empresa', get titulo() { return t`Empresas`; } },
] as const;

const volver = () => (router.canGoBack() ? router.back() : router.replace('/mas'));

// "Tus clientes" (diseño ClientesLista): personas y empresas por separado,
// agrupadas por letra, con búsqueda por nombre, RUC o cédula. SectionList
// virtualizada; las filas no tienen sombras ni animaciones propias.
export default function Clientes() {
  const { top } = useSafeAreaInsets();
  const [busqueda, setBusqueda] = useState('');
  const [tipo, setTipo] = useState<TipoCliente>('persona');
  const diferida = useDeferredValue(busqueda);
  const puedeEditar = usePuedeEditar('clientes');
  const clientes = useQuery({ queryKey: CLAVES_CLIENTES.lista, queryFn: consultarClientes });
  const estado = usePantallaDeEstado(clientes, { onVolver: volver });
  if (estado) return estado;

  const todos = clientes.data ?? [];
  const grupos = agruparPorLetra(filtrarClientes(todos, diferida, tipo));

  return (
    <View style={{ flex: 1, paddingTop: top + spacing.xs, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <EncabezadoAdmin texto={t`Tus`} destacado={t`clientes`} respaldo="/mas" />
      <View style={{ gap: spacing.sm }}>
        <CampoBusqueda
          valor={busqueda}
          onCambiar={setBusqueda}
          placeholder={t`Buscar por nombre, RUC o cédula`}
          accessibilityLabel={t`Buscar cliente`}
        />
        <View style={{ paddingHorizontal: spacing.md }}>
          <SelectorPestanas opciones={PESTANAS} valor={tipo} onCambiar={setTipo} accessibilityLabel={t`Tipo de cliente`} />
        </View>
      </View>

      <SectionList
        sections={clientes.data ? grupos : []}
        keyExtractor={(c) => c.id}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingHorizontal: spacing.md, paddingBottom: 100 }}
        renderSectionHeader={({ section }) => (
          <Texto variante="seccion" accessibilityRole="header" style={{ paddingTop: 14, paddingBottom: 6, paddingHorizontal: 4 }}>
            {section.title}
          </Texto>
        )}
        renderItem={({ item }) => <FilaCliente cliente={item} />}
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
        ListEmptyComponent={
          clientes.data ? (
            <View style={{ alignItems: 'center', gap: 6, paddingTop: spacing.xl }}>
              <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold }}>
                {todos.length === 0 ? t`Aún no hay clientes` : t`Ningún cliente coincide`}
              </Texto>
              <Texto variante="nota" style={{ textAlign: 'center' }}>
                {todos.length === 0
                  ? puedeEditar
                    ? t`Agrega el primero con el botón +.`
                    : t`Cuando tu equipo agregue uno, aparecerá aquí.`
                  : t`Prueba con otra búsqueda o pestaña.`}
              </Texto>
            </View>
          ) : (
            <Texto variante="nota" style={{ padding: spacing.md }}>
              {t`Cargando…`}
            </Texto>
          )
        }
      />
      {puedeEditar && (
        <BotonFlotante etiqueta={t`Nuevo cliente`} onPress={() => router.push({ pathname: '/cliente/nuevo', params: { tipo } })} />
      )}
    </View>
  );
}

function FilaCliente({ cliente }: { cliente: ClienteResumen }) {
  const documento = `${cliente.tipo === 'empresa' ? 'RUC' : t`Cédula`} ${cliente.identificacion}`;
  return (
    <Presionable
      accessibilityLabel={`${cliente.nombre}, ${documento}, ${textoCasos(cliente.totalCasos)}`}
      onPress={() => router.push({ pathname: '/cliente/[id]', params: { id: cliente.id } })}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 12,
        borderRadius: 18,
        borderCurve: 'continuous',
        backgroundColor: colors.superficie,
      }}>
      <CuadroIniciales nombre={cliente.nombre} />
      <View style={{ flex: 1 }}>
        <Texto variante="cuerpo" numberOfLines={1} style={{ fontFamily: fontFamily.bold }}>
          {cliente.nombre}
        </Texto>
        <Texto variante="nota">{documento}</Texto>
      </View>
      <Texto
        variante="nota"
        style={{
          paddingHorizontal: 10,
          paddingVertical: 3,
          borderRadius: 999,
          overflow: 'hidden',
          backgroundColor: colors.tonos.violeta.fondo,
          color: colors.tonos.violeta.fuerte,
          fontFamily: fontFamily.bold,
        }}>
        {textoCasos(cliente.totalCasos)}
      </Texto>
    </Presionable>
  );
}
