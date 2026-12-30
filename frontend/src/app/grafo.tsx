import { t } from '@lingui/core/macro';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useMemo, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Boton } from '@/components/boton';
import { EstadoVacio } from '@/components/estado-vacio';
import { Icono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { ChipFiltro, EncabezadoAdmin, FilaFiltros } from '@/features/administracion/piezas';
import { acomodarGrafo } from '@/features/grafos/acomodo';
import { claveRed, consultarRed } from '@/features/grafos/api';
import type { CentroGrafo, NodoGrafo, RedGrafo, TipoNodo } from '@/features/grafos/contrato';
import { LienzoGrafo } from '@/features/grafos/lienzo';
import { ESTILO_TIPO, nombreRelacion, rutaDeNodo, textoNodos, textoRelaciones } from '@/features/grafos/tipos';
import { colors, fontFamily, gradients, sizes, spacing } from '@/theme';

/**
 * La tarjeta no debe comerse el mapa: en un celular bajo (menos de 760 de
 * alto, como uno de 320 de ancho) muestra una relación y la descripción en
 * una línea; en los demás, tres y dos líneas.
 */
export function tamanoTarjeta(altoPantalla: number) {
  return altoPantalla < 760 ? { relaciones: 1, lineasDescripcion: 1 } : { relaciones: 3, lineasDescripcion: 2 };
}

// "Mapa del cliente" o "Mapa del caso" (diseño Grafo, GET /grafos/red,
// docs/api/grafos.md). Se abre desde la ficha del cliente o del caso; el
// central es ese cliente o caso. Tocar una píldora la elige y la tarjeta de
// abajo dice qué es y con qué se relaciona; "Centrar aquí" pide la red
// alrededor de ese nodo. La IA lee el grafo completo de la empresa: este
// recorte es solo para dibujar.
export default function Grafo() {
  const { top, bottom } = useSafeAreaInsets();
  const { tipo, id } = useLocalSearchParams<{ tipo?: string; id?: string }>();
  const inicial: CentroGrafo = { tipo: tipo === 'caso' ? 'caso' : 'cliente', referenciaId: id ?? '' };
  const respaldo: Href = tipo === 'caso' ? `/caso/${id}` : `/cliente/${id}`;
  const volver = () => (router.canGoBack() ? router.back() : router.replace(respaldo));

  const [centro, setCentro] = useState<CentroGrafo>(inicial);
  const red = useQuery({
    queryKey: claveRed(centro),
    queryFn: () => consultarRed(centro),
    staleTime: 60_000,
    // Al recentrar se sigue viendo el mapa anterior hasta que llega el nuevo.
    placeholderData: keepPreviousData,
  });
  const estado = usePantallaDeEstado(red, { onVolver: volver });
  if (estado) return estado;

  const destacado = inicial.tipo === 'caso' ? t`del caso` : t`del cliente`;
  return (
    <View style={{ flex: 1, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro, paddingTop: top + spacing.xs }}>
      <StatusBar style="auto" />
      <EncabezadoAdmin
        texto={t`Mapa`}
        destacado={destacado}
        subtitulo={red.data ? `${textoNodos(red.data.totalNodos)} · ${textoRelaciones(red.data.totalAristas)}` : t`Cargando…`}
        respaldo={respaldo}
      />
      {red.data && (
        <Mapa
          red={red.data}
          cargando={red.isPlaceholderData}
          bottom={bottom}
          volverA={'nodoId' in centro ? (inicial.tipo === 'caso' ? t`Volver al caso` : t`Volver al cliente`) : null}
          onCentrar={(nodoId) => setCentro({ nodoId })}
          onVolverAlInicial={() => setCentro(inicial)}
        />
      )}
    </View>
  );
}

function Mapa({
  red,
  cargando,
  bottom,
  volverA,
  onCentrar,
  onVolverAlInicial,
}: {
  red: RedGrafo;
  cargando: boolean;
  bottom: number;
  /** Texto del botón para regresar al mapa con el que se abrió; null si ya es ese. */
  volverA: string | null;
  onCentrar: (nodoId: string) => void;
  onVolverAlInicial: () => void;
}) {
  // Se acomoda una sola vez por mapa (no al filtrar): las píldoras no saltan.
  const acomodo = useMemo(() => acomodarGrafo(red.nodos, red.aristas), [red]);
  const [ocultos, setOcultos] = useState<ReadonlySet<TipoNodo>>(new Set());
  const [elegidoId, setElegidoId] = useState<string | null>(null);
  const elegido = red.nodos.find((n) => n.id === (elegidoId ?? acomodo.centroId)) ?? null;

  const tipos = [...new Set(red.nodos.filter((n) => n.id !== acomodo.centroId).map((n) => n.tipo))];
  const visibles = red.nodos.filter((n) => n.id === acomodo.centroId || !ocultos.has(n.tipo));
  const ids = new Set(visibles.map((n) => n.id));
  const aristas = red.aristas.filter((a) => ids.has(a.origenId) && ids.has(a.destinoId));

  if (!red.nodos.length) {
    return (
      <EstadoVacio
        texto={t`Todavía no hay`}
        destacado={t`mapa`}
        descripcion={t`El mapa se arma cuando se analizan documentos con la IA. Sube o analiza un documento de este caso y vuelve.`}
        tema="documentos"
      />
    );
  }

  function alternar(tipo: TipoNodo) {
    const siguiente = new Set(ocultos);
    if (siguiente.has(tipo)) siguiente.delete(tipo);
    else siguiente.add(tipo);
    setOcultos(siguiente);
  }

  return (
    <>
      <FilaFiltros>
        {tipos.map((tipo) => (
          <ChipFiltro key={tipo} texto={ESTILO_TIPO[tipo].nombre} elegido={!ocultos.has(tipo)} onPress={() => alternar(tipo)} />
        ))}
      </FilaFiltros>
      <View style={{ flex: 1, opacity: cargando ? 0.5 : 1 }}>
        <LienzoGrafo nodos={visibles} aristas={aristas} acomodo={acomodo} elegidoId={elegido?.id ?? null} onElegir={setElegidoId} />
        {/* Tras "Centrar aquí" en otros nodos, un toque regresa al cliente (o
            caso) del que se partió. Fijo sobre el mapa para no perderlo. */}
        {volverA && (
          <Presionable
            accessibilityRole="button"
            accessibilityLabel={volverA}
            onPress={onVolverAlInicial}
            style={{
              position: 'absolute',
              left: 16,
              bottom: 16,
              height: sizes.tactilMinimo,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingLeft: 12,
              paddingRight: 16,
              borderRadius: sizes.tactilMinimo / 2,
              // Sólido y con sombra: flota sobre las píldoras y debe leerse siempre.
              backgroundColor: colors.superficie,
              boxShadow: '0 6px 20px -8px rgba(60,40,140,0.45)',
            }}>
            <Icono nombre="volver" tamano={18} />
            <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold, fontSize: 14 }}>
              {volverA}
            </Texto>
          </Presionable>
        )}
      </View>
      {red.truncado && (
        <Texto variante="nota" style={{ textAlign: 'center', paddingHorizontal: spacing.md }}>
          {t`Se muestran los más cercanos. Toca un nodo y "Centrar aquí" para ver lo que hay alrededor.`}
        </Texto>
      )}
      {elegido && (
        <TarjetaNodo
          nodo={elegido}
          red={red}
          esCentro={elegido.id === acomodo.centroId}
          bottom={bottom}
          onCentrar={() => onCentrar(elegido.id)}
        />
      )}
    </>
  );
}

function TarjetaNodo({
  nodo,
  red,
  esCentro,
  bottom,
  onCentrar,
}: {
  nodo: NodoGrafo;
  red: RedGrafo;
  esCentro: boolean;
  bottom: number;
  onCentrar: () => void;
}) {
  const estilo = ESTILO_TIPO[nodo.tipo];
  const porId = new Map(red.nodos.map((n) => [n.id, n]));
  const suyas = red.aristas.filter((a) => a.origenId === nodo.id || a.destinoId === nodo.id);
  const ruta = rutaDeNodo(nodo);

  function preguntar() {
    // El chat ya sabe leer un caso o un documento como contexto; lo demás va como pregunta.
    if (nodo.tipo === 'caso' && nodo.referenciaId) return router.push({ pathname: '/chat', params: { casoId: nodo.referenciaId } });
    if (nodo.tipo === 'documento' && nodo.referenciaId)
      return router.push({ pathname: '/chat', params: { documentoId: nodo.referenciaId } });
    router.push({ pathname: '/chat', params: { pregunta: t`¿Qué sabes de ${nodo.etiqueta} en mis casos?` } });
  }

  const tamano = tamanoTarjeta(useWindowDimensions().height);
  // "Centrar aquí" lleva ícono y es más largo que "Abrir": a 320 de ancho, con partes iguales tocaba los bordes.
  const abrir = ruta && <Boton titulo={t`Abrir`} variante="oscuro" onPress={() => router.push(ruta)} style={{ flex: 1 }} />;
  const centrar = !esCentro && <Boton titulo={t`Centrar aquí`} variante="borde" icono="red" iconoAlInicio onPress={onCentrar} style={{ flex: 1.5 }} />;
  const preguntarIA = <Boton titulo={t`Preguntar a la IA`} variante="morado" icono="chispa" iconoAlInicio onPress={preguntar} />;

  return (
    <View
      testID="tarjeta-nodo"
      style={{
        marginHorizontal: 12,
        marginTop: spacing.xs,
        marginBottom: bottom + spacing.sm,
        padding: spacing.md,
        gap: 10,
        borderRadius: 24,
        borderCurve: 'continuous',
        backgroundColor: colors.superficie,
        boxShadow: '0 -10px 40px -18px rgba(60,40,140,0.45)',
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: estilo.tono.fondo }}>
          <Icono nombre={estilo.icono} tamano={20} color={estilo.tono.color} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          {/* Las relaciones van junto al tipo y no en una etiqueta aparte: en
              un celular angosto la etiqueta cortaba el nombre del nodo. */}
          <Texto variante="nota" numberOfLines={1} style={{ fontSize: 11 }}>
            <Texto variante="nota" style={{ fontFamily: fontFamily.extrabold, fontSize: 11, letterSpacing: 0.6 }}>
              {estilo.nombre.toUpperCase()}
            </Texto>
            {` · ${textoRelaciones(suyas.length)}`}
          </Texto>
          <Texto variante="cuerpo" numberOfLines={2} style={{ fontFamily: fontFamily.extrabold, fontSize: 16 }}>
            {nodo.etiqueta}
          </Texto>
        </View>
      </View>

      {nodo.descripcion ? (
        <Texto variante="nota" numberOfLines={tamano.lineasDescripcion}>
          {nodo.descripcion}
        </Texto>
      ) : null}
      {suyas.slice(0, tamano.relaciones).map((a) => {
        const otro = porId.get(a.origenId === nodo.id ? a.destinoId : a.origenId);
        if (!otro) return null;
        // Leída desde el nodo elegido: "Firma → Demanda.pdf" o, al revés, "Demanda.pdf · Firma".
        const desdeAqui = a.origenId === nodo.id;
        return (
          <Texto key={a.id} variante="nota" numberOfLines={1}>
            {desdeAqui ? `${nombreRelacion(a.relacion)} → ${otro.etiqueta}` : `${otro.etiqueta} · ${nombreRelacion(a.relacion)}`}
          </Texto>
        );
      })}

      {/* "Preguntar a la IA" va siempre en su propia fila: junto a otro botón
          no cabía en un celular angosto ("Centrar aquí" se encimaba con ella
          y su texto salía cortado). Dos filas armadas a mano: con flexWrap,
          Yoga medía solo la primera. */}
      {(abrir || centrar) && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {abrir}
          {centrar}
        </View>
      )}
      {preguntarIA}
    </View>
  );
}
