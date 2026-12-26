import { t } from '@lingui/core/macro';
import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { memo, useMemo, useState } from 'react';
import { RefreshControl, SectionList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Boton } from '@/components/boton';
import { EstadoVacio } from '@/components/estado-vacio';
import { Icono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { SelectorPestanas } from '@/components/selector-pestanas';
import { Texto } from '@/components/texto';
import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { EncabezadoAdmin } from '@/features/administracion/piezas';
import { agruparPorDia } from '@/features/agenda/esquemas';
import { CLAVES_AVISOS, consultarAvisos } from '@/features/notificaciones/api';
import type { Aviso, FiltroAvisos, PaginaAvisos } from '@/features/notificaciones/contrato';
import { cuandoAviso, destinoAviso, estiloAviso, PESTANAS, type Pestana } from '@/features/notificaciones/reglas';
import { useMarcarAvisos } from '@/features/notificaciones/use-avisos';
import { colors, fontFamily, gradients, sizes, spacing } from '@/theme';

type Paginas = InfiniteData<PaginaAvisos, string | null>;

const volver = () => (router.canGoBack() ? router.back() : router.replace('/inicio'));

// "Notificaciones" (diseño Notificaciones): lo que pasó en la empresa activa y
// tiene que ver con la persona. Tocar un aviso lo marca como leído y lleva a
// lo suyo. El servidor filtra y pagina; aquí solo se dibuja.
export default function Notificaciones() {
  const { top, bottom } = useSafeAreaInsets();
  const cliente = useQueryClient();
  const marcar = useMarcarAvisos();
  const [pestana, setPestana] = useState<Pestana>('todas');
  const [refrescando, setRefrescando] = useState(false);

  const filtro: FiltroAvisos = { tipos: PESTANAS.find((p) => p.valor === pestana)?.tipos };
  const clave = CLAVES_AVISOS.lista(filtro);
  const consulta = useInfiniteQuery({
    queryKey: clave,
    queryFn: async ({ pageParam }) => {
      const pagina = await consultarAvisos(filtro, pageParam);
      // La campana del Inicio queda al día con lo que dijo el servidor, sin pedirlo aparte.
      cliente.setQueryData(CLAVES_AVISOS.noLeidas, { noLeidas: pagina.noLeidas });
      return pagina;
    },
    initialPageParam: null as string | null,
    getNextPageParam: (ultima) => ultima.siguiente,
    staleTime: 30_000,
  });

  const avisos = useMemo(() => consulta.data?.pages.flatMap((p) => p.avisos) ?? [], [consulta.data]);
  const dias = useMemo(() => agruparPorDia(avisos), [avisos]);
  const noLeidas = consulta.data?.pages[0]?.noLeidas ?? 0;

  const estado = usePantallaDeEstado(consulta, { onVolver: volver });
  if (estado) return estado;

  const abrir = (aviso: Aviso) => {
    if (!aviso.leida) marcar.una(aviso.id);
    const destino = destinoAviso(aviso.enlace);
    if (destino) router.push(destino);
  };
  // Al deslizar hacia abajo se pide solo la primera página, no todas las que ya se leyeron.
  const refrescar = async () => {
    setRefrescando(true);
    cliente.setQueryData<Paginas>(clave, (d) => d && { pages: d.pages.slice(0, 1), pageParams: d.pageParams.slice(0, 1) });
    await consulta.refetch();
    setRefrescando(false);
  };
  // Sin `cancelRefetch: false` la lista puede avisar dos veces y cancelar la petición en curso.
  const pedirSiguiente = () => void consulta.fetchNextPage({ cancelRefetch: false });
  const cargarMas = () => {
    if (consulta.hasNextPage && !consulta.isFetching && !consulta.isFetchNextPageError) pedirSiguiente();
  };

  return (
    <View style={{ flex: 1, paddingTop: top + spacing.xs, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <EncabezadoAdmin texto={t`Tus`} destacado={t`notificaciones`} respaldo="/inicio" />

      <View style={{ paddingHorizontal: spacing.md }}>
        <SelectorPestanas opciones={PESTANAS} valor={pestana} onCambiar={setPestana} accessibilityLabel={t`Qué notificaciones ver`} />
      </View>
      {/* Bajo las pestañas y no junto al título: en un celular angosto el título se partía. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: spacing.md }}>
        <Texto variante="nota" accessibilityLiveRegion="polite">
          {noLeidas === 0 ? t`Todo leído` : noLeidas === 1 ? t`1 sin leer` : t`${noLeidas} sin leer`}
        </Texto>
        <Presionable
          accessibilityRole="button"
          accessibilityState={{ disabled: noLeidas === 0 }}
          disabled={noLeidas === 0}
          onPress={marcar.todas}
          style={{ minHeight: sizes.tactilMinimo, justifyContent: 'center', opacity: noLeidas === 0 ? 0.45 : 1 }}>
          <Texto variante="enlace">{t`Marcar todo como leído`}</Texto>
        </Presionable>
      </View>

      <SectionList
        testID="avisos"
        sections={dias}
        keyExtractor={(a) => a.id}
        renderItem={({ item }) => <FilaAviso aviso={item} onAbrir={abrir} />}
        renderSectionHeader={({ section }) => (
          <Texto variante="seccion" accessibilityRole="header" style={{ paddingTop: 16, paddingBottom: 8 }}>
            {section.title}
          </Texto>
        )}
        stickySectionHeadersEnabled={false}
        onEndReached={cargarMas}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl refreshing={refrescando} onRefresh={() => void refrescar()} colors={[colors.acento]} tintColor={colors.acento} />
        }
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: spacing.md, paddingTop: 0, paddingBottom: bottom + spacing.xl }}
        ListEmptyComponent={
          !consulta.data ? (
            <Texto variante="subtitulo" style={{ textAlign: 'center', paddingTop: spacing.lg }}>
              {t`Cargando…`}
            </Texto>
          ) : (
            <EstadoVacio
              texto={t`Todo`}
              destacado={t`al día`}
              descripcion={
                pestana === 'todas'
                  ? t`Aquí te avisamos de plazos, audiencias y novedades de tu equipo.`
                  : t`No hay notificaciones de este tipo.`
              }
            />
          )
        }
        ListFooterComponent={
          consulta.isFetchNextPageError ? (
            <View style={{ gap: 8, paddingTop: spacing.sm }}>
              <Texto variante="nota" style={{ textAlign: 'center' }}>
                {t`No se pudieron cargar las notificaciones anteriores.`}
              </Texto>
              <Boton titulo={t`Reintentar`} variante="blanco" onPress={pedirSiguiente} />
            </View>
          ) : consulta.isFetchingNextPage ? (
            <Texto variante="nota" accessibilityLiveRegion="polite" style={{ textAlign: 'center', paddingTop: spacing.sm }}>
              {t`Cargando más…`}
            </Texto>
          ) : undefined
        }
      />
    </View>
  );
}

// Un solo ícono de Skia por fila y sin entrada animada ni punto que late (el
// diseño los tenía): la lista crece al bajar y en un celular lento se siente.
const FilaAviso = memo(function FilaAviso({ aviso, onAbrir }: { aviso: Aviso; onAbrir: (a: Aviso) => void }) {
  const { icono, tono } = estiloAviso(aviso.tipo);
  const cuando = cuandoAviso(aviso);
  const leida = aviso.leida;
  return (
    <Presionable
      testID={`aviso-${aviso.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${leida ? '' : t`Sin leer. `}${aviso.titulo}. ${aviso.cuerpo}. ${cuando}`}
      onPress={() => onAbrir(aviso)}
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 12,
        padding: 14,
        marginBottom: 8,
        borderRadius: 18,
        borderCurve: 'continuous',
        borderWidth: 1,
        borderColor: leida ? 'transparent' : colors.superficie,
        backgroundColor: leida ? colors.superficieTenue : colors.superficie,
      }}>
      <View
        style={{
          width: 42,
          height: 42,
          borderRadius: 14,
          borderCurve: 'continuous',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: tono.fondo,
        }}>
        <Icono nombre={icono} tamano={20} color={tono.color} />
      </View>
      <View style={{ flex: 1, gap: 3, paddingRight: 14 }}>
        <Texto variante="cuerpo" style={{ fontFamily: leida ? fontFamily.semibold : fontFamily.bold, fontSize: 14 }}>
          {aviso.titulo}
        </Texto>
        <Texto variante="cuerpo" style={{ fontSize: 13, color: leida ? colors.textoSecundario : colors.etiqueta, lineHeight: 18 }}>
          {aviso.cuerpo}
        </Texto>
        <Texto variante="nota">{cuando}</Texto>
      </View>
      {!leida && (
        <View
          testID="sin-leer"
          style={{ position: 'absolute', right: 14, top: 16, width: 9, height: 9, borderRadius: 5, backgroundColor: colors.acento }}
        />
      )}
    </Presionable>
  );
});
