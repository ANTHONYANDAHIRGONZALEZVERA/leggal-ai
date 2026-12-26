import { t } from '@lingui/core/macro';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BotonVolver } from '@/components/boton-volver';
import { Icono, type NombreIcono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { ChipFiltro, FilaFiltros, Seccion } from '@/features/administracion/piezas';
import { buscar, claveBusqueda } from '@/features/busqueda/api';
import { MINIMO_BUSQUEDA, type GrupoBusqueda, type ResultadoBusqueda } from '@/features/busqueda/contrato';
import { resaltar } from '@/features/busqueda/resaltar';
import { esErrorDeRed } from '@/services/conexion';
import { usePreferencias } from '@/services/preferencias';
import { colors, fontFamily, gradients, spacing, type, vivo } from '@/theme';
import { useConRetraso } from '@/utils/use-con-retraso';

const GRUPOS: {
  clave: GrupoBusqueda;
  titulo: string;
  icono: NombreIcono;
  fondo: string;
  color: string;
  ruta: (id: string) => Href;
}[] = vivo([
  {
    clave: 'casos',
    get titulo() { return t`Casos`; },
    icono: 'carpeta',
    get fondo() { return colors.tonos.violeta.fondo; },
    get color() { return colors.acento; },
    ruta: (id) => ({ pathname: '/caso/[id]', params: { id } }),
  },
  {
    clave: 'clientes',
    get titulo() { return t`Clientes`; },
    icono: 'maletin',
    get fondo() { return colors.tonos.turquesa.fondo; },
    get color() { return colors.tonos.turquesa.color; },
    ruta: (id) => ({ pathname: '/cliente/[id]', params: { id } }),
  },
  {
    clave: 'documentos',
    get titulo() { return t`Documentos`; },
    icono: 'documento',
    get fondo() { return colors.tonos.rosa.fondo; },
    get color() { return colors.tonos.rosa.color; },
    ruta: (id) => ({ pathname: '/documento/[id]', params: { id } }),
  },
  {
    clave: 'actividades',
    get titulo() { return t`Actividades`; },
    icono: 'calendario',
    get fondo() { return colors.tonos.azul.fondo; },
    get color() { return colors.tonos.azul.color; },
    ruta: (id) => ({ pathname: '/actividad/[id]', params: { id } }),
  },
]);

// "Buscar" (diseño Busqueda): en casos, clientes, documentos y actividades a
// la vez, solo en lo que su rol puede ver. Pide al servidor cuando deja de
// escribir 300 ms (no en cada letra) y mientras tanto deja los resultados
// anteriores. Las búsquedas recientes son de este teléfono.
export default function Busqueda() {
  const { top } = useSafeAreaInsets();
  const [texto, setTexto] = useState('');
  const [grupo, setGrupo] = useState<GrupoBusqueda | null>(null);
  const recientes = usePreferencias((p) => p.busquedasRecientes);
  const recordar = usePreferencias((p) => p.recordarBusqueda);
  const q = useConRetraso(texto.trim(), 300);
  const activa = q.length >= MINIMO_BUSQUEDA;
  const resultados = useQuery({
    queryKey: claveBusqueda(q),
    queryFn: () => buscar(q),
    enabled: activa,
    placeholderData: keepPreviousData,
    meta: { accesoPropio: true },
  });

  const visibles = GRUPOS.filter((g) => (!grupo || g.clave === grupo) && (resultados.data?.[g.clave].length ?? 0) > 0);
  const abrir = (g: (typeof GRUPOS)[number], r: ResultadoBusqueda) => {
    recordar(q);
    router.push(g.ruta(r.id));
  };

  return (
    <View style={{ flex: 1, paddingTop: top + spacing.xs, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: spacing.md }}>
        <BotonVolver respaldo="/inicio" />
        <View
          style={{
            flex: 1,
            height: 48,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            paddingHorizontal: 14,
            borderRadius: 16,
            borderWidth: 1.5,
            borderColor: colors.borde,
            backgroundColor: colors.superficie,
          }}>
          <Icono nombre="lupa" tamano={18} color={colors.textoSecundario} />
          <TextInput
            accessibilityLabel={t`Buscar`}
            placeholder={t`Buscar`}
            placeholderTextColor={colors.textoSecundario}
            autoFocus
            value={texto}
            onChangeText={setTexto}
            onSubmitEditing={() => texto.trim().length >= MINIMO_BUSQUEDA && recordar(texto)}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            style={[type.cuerpo, { flex: 1, height: '100%', padding: 0 }]}
          />
          {!!texto && (
            <Presionable accessibilityLabel={t`Borrar búsqueda`} onPress={() => setTexto('')} hitSlop={10}>
              <Icono nombre="cerrar" tamano={14} color={colors.textoSecundario} />
            </Presionable>
          )}
        </View>
      </View>

      <FilaFiltros style={{ paddingTop: spacing.sm }}>
        <ChipFiltro texto={t`Todo`} elegido={!grupo} onPress={() => setGrupo(null)} />
        {GRUPOS.map((g) => (
          <ChipFiltro key={g.clave} texto={g.titulo} elegido={grupo === g.clave} onPress={() => setGrupo(g.clave)} />
        ))}
      </FilaFiltros>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: spacing.xl }}>
        {!activa ? (
          <>
            {recientes.length > 0 && (
              <>
                <Seccion>{t`Recientes`}</Seccion>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: spacing.md }}>
                  {recientes.map((r) => (
                    <ChipFiltro key={r} texto={r} elegido={false} onPress={() => setTexto(r)} />
                  ))}
                </View>
              </>
            )}
            {/* Sin esto, al abrir la búsqueda la pantalla queda en blanco y no se sabe qué buscar. */}
            <View style={{ flexDirection: 'row', gap: 10, padding: spacing.md, paddingTop: spacing.lg }}>
              <Icono nombre="lupa" tamano={16} color={colors.textoSecundario} />
              <Texto variante="nota" style={{ flex: 1 }}>
                {texto.trim().length > 0 && texto.trim().length < MINIMO_BUSQUEDA
                  ? t`Escribe al menos ${MINIMO_BUSQUEDA} letras para buscar.`
                  : t`Busca por número de proceso, nombre del cliente o título de un documento o actividad.`}
              </Texto>
            </View>
          </>
        ) : (
          <>
            <Presionable
              accessibilityLabel={t`Preguntar a la IA sobre ${q}`}
              onPress={() => {
                recordar(q);
                router.push({ pathname: '/chat', params: { pregunta: q } });
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                margin: spacing.md,
                marginBottom: 0,
                padding: 14,
                borderRadius: 16,
                backgroundImage: gradients.botonMorado,
              }}>
              <Icono nombre="chispa" tamano={16} color={colors.sobreOscuro} />
              <Texto
                variante="cuerpo"
                numberOfLines={1}
                style={{ flex: 1, color: colors.sobreOscuro, fontFamily: fontFamily.bold, fontSize: 14 }}>{t`Preguntar a la IA sobre “${q}”`}</Texto>
            </Presionable>

            {resultados.isError && (
              <Texto variante="nota" style={{ padding: spacing.md, textAlign: 'center' }}>
                {esErrorDeRed(resultados.error) ? t`Sin conexión: no se pudo buscar.` : t`No se pudo buscar. Inténtalo de nuevo.`}
              </Texto>
            )}
            {resultados.data && visibles.length === 0 && !resultados.isFetching && (
              <Texto variante="nota" style={{ padding: spacing.lg, textAlign: 'center' }}>{t`Sin resultados para “${q}”.`}</Texto>
            )}
            {visibles.map((g) => (
              <View key={g.clave}>
                <Seccion>{g.titulo}</Seccion>
                <View style={{ gap: 8, paddingHorizontal: spacing.md }}>
                  {resultados.data![g.clave].map((r) => (
                    <FilaResultado key={r.id} grupo={g} resultado={r} buscado={q} onPress={() => abrir(g, r)} />
                  ))}
                </View>
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function FilaResultado({
  grupo,
  resultado,
  buscado,
  onPress,
}: {
  grupo: (typeof GRUPOS)[number];
  resultado: ResultadoBusqueda;
  buscado: string;
  onPress: () => void;
}) {
  const { antes, hallado, despues } = resaltar(resultado.titulo, buscado);
  return (
    <Presionable
      accessibilityLabel={`${resultado.titulo}, ${resultado.detalle}`}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 12,
        borderRadius: 16,
        backgroundColor: colors.superficie,
      }}>
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 11,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: grupo.fondo,
        }}>
        <Icono nombre={grupo.icono} tamano={17} color={grupo.color} />
      </View>
      <View style={{ flex: 1 }}>
        <Texto variante="cuerpo" numberOfLines={1} style={{ fontSize: 14 }}>
          {antes}
          <Texto variante="cuerpo" style={{ fontSize: 14, fontFamily: fontFamily.extrabold, color: colors.acento }}>
            {hallado}
          </Texto>
          {despues}
        </Texto>
        <Texto variante="nota" numberOfLines={1}>
          {resultado.detalle}
        </Texto>
      </View>
    </Presionable>
  );
}
