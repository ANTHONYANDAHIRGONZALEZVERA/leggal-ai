import { t } from '@lingui/core/macro';
import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { memo, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, SectionList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Boton } from '@/components/boton';
import { HojaInferior } from '@/components/hoja-inferior';
import { HojaOpciones, type Opcion } from '@/components/hoja-opciones';
import { Icono, type NombreIcono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { CLAVES, consultarMiembros, consultarRoles } from '@/features/administracion/api';
import { ChipFiltro, EncabezadoAdmin, FilaFiltros } from '@/features/administracion/piezas';
import { hora } from '@/features/agenda/esquemas';
import { CLAVES_AUDITORIA, consultarAuditoria } from '@/features/auditoria/api';
import type { EventoAuditoria, FiltroAuditoria, PaginaAuditoria } from '@/features/auditoria/contrato';
import {
  agruparPorDia,
  crearNombres,
  cuandoFue,
  datosDelCambio,
  describir,
  desdeDe,
  nombreActor,
  PERIODOS,
  textoDispositivo,
  TIPOS_EVENTO,
  type Nombres,
} from '@/features/auditoria/reglas';
import { colors, fontFamily, gradients, spacing } from '@/theme';
import { iniciales } from '@/utils/texto';

type Persona = { id: string; nombre: string };
type Paginas = InfiniteData<PaginaAuditoria, string | null>;

/** Más de una docena no cabe en la hoja; a las demás se llega desde un evento suyo. */
const MAXIMO_PERSONAS = 12;
const volver = () => (router.canGoBack() ? router.back() : router.replace('/administrar-empresa'));

// "Bitácora de auditoría" (diseño Auditoria, GET /audit): quién hizo qué en la
// empresa, cuándo y desde dónde. Solo lectura y solo para quien tiene
// Auditoría en "ver". El servidor filtra y pagina; aquí solo se dibuja.
export default function Auditoria() {
  const { top, bottom } = useSafeAreaInsets();
  const cliente = useQueryClient();
  const [accion, setAccion] = useState<string | undefined>();
  const [persona, setPersona] = useState<Persona | null>(null);
  // Se calcula al elegir: así la fecha no cambia en cada dibujo ni repite la petición.
  const [periodo, setPeriodo] = useState<{ titulo: string; desde?: string }>({ titulo: PERIODOS[0].titulo });
  const [abierto, setAbierto] = useState<EventoAuditoria | null>(null);
  const [opciones, setOpciones] = useState<Opcion[] | null>(null);
  const [refrescando, setRefrescando] = useState(false);

  const filtro: FiltroAuditoria = { accion, usuarioId: persona?.id, desde: periodo.desde };
  const clave = CLAVES_AUDITORIA.lista(filtro);
  const consulta = useInfiniteQuery({
    queryKey: clave,
    queryFn: ({ pageParam }) => consultarAuditoria(filtro, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (ultima) => ultima.siguiente,
    staleTime: 30_000,
  });
  // Solo para poner nombres: si su rol no los puede ver, la bitácora igual se lee.
  const miembros = useQuery({ queryKey: CLAVES.miembros, queryFn: consultarMiembros, meta: { accesoPropio: true } });
  const roles = useQuery({ queryKey: CLAVES.roles, queryFn: consultarRoles, meta: { accesoPropio: true } });

  const eventos = useMemo(() => consulta.data?.pages.flatMap((p) => p.eventos) ?? [], [consulta.data]);
  const dias = useMemo(() => agruparPorDia(eventos), [eventos]);
  const nombres = useMemo(() => crearNombres(eventos, miembros.data, roles.data), [eventos, miembros.data, roles.data]);

  const estado = usePantallaDeEstado(consulta, { onVolver: volver });
  if (estado) return estado;

  const elegir = (hacer: () => void) => () => {
    setOpciones(null);
    hacer();
  };
  const elegirPeriodo = () =>
    setOpciones(
      PERIODOS.map(({ titulo, dias: n }) => ({
        titulo,
        elegida: titulo === periodo.titulo,
        onPress: elegir(() => setPeriodo({ titulo, desde: desdeDe(n) })),
      })),
    );
  // Las personas salen de lo que ya se cargó en esta empresa, con o sin filtros:
  // "Miembros" no sirve, porque da el id de la membresía y no el de la persona.
  const elegirPersona = () => {
    const vistas = new Map<string, Persona>();
    for (const [, datos] of cliente.getQueriesData<Paginas>({ queryKey: CLAVES_AUDITORIA.todas }))
      for (const pagina of datos?.pages ?? []) for (const { actor } of pagina.eventos) if (actor) vistas.set(actor.id, actor);
    setOpciones([
      { titulo: t`Todas las personas`, elegida: persona === null, onPress: elegir(() => setPersona(null)) },
      ...[...vistas.values()].slice(0, MAXIMO_PERSONAS).map((p) => ({
        titulo: p.nombre,
        elegida: p.id === persona?.id,
        onPress: elegir(() => setPersona(p)),
      })),
    ]);
  };
  // Al deslizar hacia abajo se pide solo la primera página, no todas las que ya se leyeron.
  const refrescar = async () => {
    setRefrescando(true);
    cliente.setQueryData<Paginas>(clave, (d) => d && { pages: d.pages.slice(0, 1), pageParams: d.pageParams.slice(0, 1) });
    await consulta.refetch();
    setRefrescando(false);
  };
  // La lista puede avisar dos veces antes de redibujarse, cuando `isFetching` aún
  // no cambió: sin `cancelRefetch: false` se cancela la petición y se repite.
  const pedirSiguiente = () => void consulta.fetchNextPage({ cancelRefetch: false });
  const cargarMas = () => {
    if (consulta.hasNextPage && !consulta.isFetching && !consulta.isFetchNextPageError) pedirSiguiente();
  };
  const conFiltros = !!(accion || persona || periodo.desde);

  return (
    <View style={{ flex: 1, paddingTop: top + spacing.xs, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <EncabezadoAdmin texto={t`Bitácora`} destacado={t`de auditoría`} respaldo="/administrar-empresa" />

      <FilaFiltros style={{ paddingVertical: 4 }}>
        {TIPOS_EVENTO.map((t) => (
          <ChipFiltro key={t.titulo} texto={t.titulo} elegido={accion === t.accion} onPress={() => setAccion(t.accion)} />
        ))}
      </FilaFiltros>
      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: spacing.md, paddingTop: 6 }}>
        <Selector icono="calendario" titulo={t`Fecha`} valor={periodo.titulo} onPress={elegirPeriodo} />
        <Selector icono="personas" titulo={t`Persona`} valor={persona?.nombre ?? t`Todas`} onPress={elegirPersona} />
      </View>

      <SectionList
        testID="registros"
        sections={dias}
        keyExtractor={(e) => e.id}
        extraData={nombres}
        renderItem={({ item }) => <FilaEvento evento={item} nombres={nombres} onAbrir={setAbierto} />}
        renderSectionHeader={({ section }) => (
          <Texto variante="seccion" accessibilityRole="header" style={{ paddingTop: 16, paddingBottom: 8 }}>
            {section.title}
          </Texto>
        )}
        stickySectionHeadersEnabled={false}
        onEndReached={cargarMas}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            refreshing={refrescando}
            onRefresh={() => void refrescar()}
            colors={[colors.acento]}
            tintColor={colors.acento}
          />
        }
        contentContainerStyle={{ paddingHorizontal: spacing.md, paddingBottom: bottom + spacing.xl }}
        ListEmptyComponent={
          <Texto variante="subtitulo" style={{ textAlign: 'center', paddingTop: spacing.lg }}>
            {!consulta.data
              ? t`Cargando…`
              : conFiltros
                ? t`No hay registros con esos filtros.`
                : t`Todavía no hay registros en esta empresa.`}
          </Texto>
        }
        ListFooterComponent={
          consulta.isFetchNextPageError ? (
            <View style={{ gap: 8, paddingTop: spacing.sm }}>
              <Texto variante="nota" style={{ textAlign: 'center' }}>
                {t`No se pudieron cargar los registros anteriores.`}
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

      <HojaOpciones visible={opciones !== null} onCerrar={() => setOpciones(null)} opciones={opciones ?? []} />
      <HojaInferior visible={abierto !== null} onCerrar={() => setAbierto(null)} titulo={t`Detalle del registro`}>
        {abierto && (
          <Detalle
            evento={abierto}
            nombres={nombres}
            onVerPersona={
              abierto.actor && abierto.actor.id !== persona?.id
                ? () => {
                    setPersona(abierto.actor);
                    setAbierto(null);
                  }
                : undefined
            }
          />
        )}
      </HojaInferior>
    </View>
  );
}

/** Filtro con su valor a la vista ("Hoy"); al tocarlo se elige en una hoja nativa. */
function Selector({ icono, titulo, valor, onPress }: { icono: NombreIcono; titulo: string; valor: string; onPress: () => void }) {
  return (
    <Presionable
      accessibilityLabel={t`${titulo}: ${valor}. Cambiar`}
      onPress={onPress}
      style={{
        flex: 1,
        height: 44,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 12,
        borderRadius: 14,
        borderCurve: 'continuous',
        backgroundColor: colors.superficie,
      }}>
      <Icono nombre={icono} tamano={16} color={colors.etiqueta} />
      <Texto variante="chip" numberOfLines={1} style={{ flex: 1, color: colors.etiqueta }}>
        {valor}
      </Texto>
      <Icono nombre="abajo" tamano={16} color={colors.textoSecundario} />
    </Presionable>
  );
}

type PropsFila = { evento: EventoAuditoria; nombres: Nombres; onAbrir: (e: EventoAuditoria) => void };

// Sin íconos (cada uno es un lienzo de Skia) ni entrada animada: la lista crece
// al bajar. El diseño las hacía aparecer una por una.
const FilaEvento = memo(function FilaEvento({ evento, nombres, onAbrir }: PropsFila) {
  const { verbo, objeto, tono } = describir(evento, nombres);
  const quien = nombreActor(evento);
  const pie = `${hora(evento.creadoEn)} · ${textoDispositivo(evento)}`;
  return (
    <Presionable
      accessibilityLabel={`${quien} ${verbo} ${objeto}, ${pie}`}
      accessibilityHint={t`Abre el detalle`}
      onPress={() => onAbrir(evento)}
      style={{ flexDirection: 'row', gap: 10 }}>
      <View style={{ alignItems: 'center' }}>
        <View
          style={{
            width: 34,
            height: 34,
            borderRadius: 17,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: evento.actor ? colors.inverso : colors.textoSecundario,
          }}>
          <Texto variante="nota" style={{ color: colors.sobreOscuro, fontFamily: fontFamily.extrabold, fontSize: 12 }}>
            {evento.actor ? iniciales(quien) : '?'}
          </Texto>
        </View>
        <View style={{ flex: 1, width: 2, minHeight: 12, marginVertical: 4, backgroundColor: colors.separador }} />
      </View>
      <View style={{ flex: 1, gap: 3, paddingBottom: 12 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 6, rowGap: 2 }}>
          <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold, fontSize: 14 }}>
            {quien}
          </Texto>
          <View style={{ paddingHorizontal: 8, paddingVertical: 1, borderRadius: 999, backgroundColor: tono.fondo }}>
            <Texto variante="nota" style={{ color: tono.texto, fontFamily: fontFamily.extrabold }}>
              {verbo}
            </Texto>
          </View>
          <Texto variante="cuerpo" style={{ fontSize: 14 }}>
            {objeto}
          </Texto>
        </View>
        <Texto variante="nota">{pie}</Texto>
      </View>
    </Presionable>
  );
});

function Detalle({ evento, nombres, onVerPersona }: { evento: EventoAuditoria; nombres: Nombres; onVerPersona?: () => void }) {
  const { verbo, objeto } = describir(evento, nombres);
  const quien = nombreActor(evento);
  const datos = [
    ...datosDelCambio(evento, nombres),
    { titulo: t`Cuándo`, valor: cuandoFue(evento) },
    { titulo: t`Desde`, valor: textoDispositivo(evento) },
    ...(evento.ip ? [{ titulo: t`Dirección IP`, valor: evento.ip }] : []),
  ];
  return (
    <>
      <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold }}>
        {quien} {verbo} {objeto}
      </Texto>
      {/* Un cambio de permisos puede traer los 8 módulos: con letra grande no cabría. */}
      <ScrollView
        style={{ flexGrow: 0, maxHeight: 320, borderRadius: 18, backgroundColor: colors.superficie }}
        contentContainerStyle={{ gap: 12, padding: 14 }}>
        {datos.map((d) => (
          <View key={d.titulo} accessible accessibilityLabel={`${d.titulo}: ${d.valor}`} style={{ gap: 2 }}>
            <Texto variante="nota">{d.titulo}</Texto>
            <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold, fontSize: 14 }}>
              {d.valor}
            </Texto>
          </View>
        ))}
      </ScrollView>
      {onVerPersona && <Boton titulo={t`Ver todo lo de ${quien}`} variante="blanco" onPress={onVerPersona} />}
    </>
  );
}
