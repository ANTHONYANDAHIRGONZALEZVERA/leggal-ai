import { t } from '@lingui/core/macro';
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Boton } from '@/components/boton';
import { BotonCircular } from '@/components/boton-circular';
import { BotonVolver } from '@/components/boton-volver';
import { Icono } from '@/components/icono';
import { SelectorPestanas } from '@/components/selector-pestanas';
import { Texto } from '@/components/texto';
import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { usePuedeEditar } from '@/features/administracion/use-puede';
import { CLAVES_CASOS, consultarCaso } from '@/features/casos/api';
import type { Caso, EventoCaso, TipoEvento } from '@/features/casos/contrato';
import { fechaCorta, textoPlazo, tituloMateria } from '@/features/casos/esquemas';
import { EtiquetaEstado } from '@/features/casos/piezas';
import { CLAVES_DOCUMENTOS, consultarDocumentos } from '@/features/documentos/api';
import { FilaDocumento } from '@/features/documentos/piezas';
import { useSubirDocumento } from '@/features/documentos/use-subir-documento';
import { avisar } from '@/services/avisos';
import { colors, fontFamily, gradients, spacing, vivo } from '@/theme';

type Pestana = 'resumen' | 'trazabilidad' | 'documentos';
const PESTANAS = [
  { valor: 'resumen', get titulo() { return t`Resumen`; } },
  { valor: 'trazabilidad', get titulo() { return t`Trazabilidad`; } },
  { valor: 'documentos', get titulo() { return t`Documentos`; } },
] as const;

/** Color del punto de cada evento, como en el diseño. */
const COLOR_EVENTO: Record<TipoEvento, string> = vivo({
  get creado() { return colors.textoSecundario; },
  get estado() { return colors.acento; },
  get plazo() { return colors.tonos.rosa.color; },
  get audiencia() { return colors.tonos.ambar.color; },
  get documento() { return colors.verdeAzulado; },
  get nota() { return colors.textoSecundario; },
});

const volver = () => (router.canGoBack() ? router.back() : router.replace('/casos'));

// "Detalle del proceso" (diseño Caso): la cabecera oscura con estado,
// cliente y responsable, y tres pestañas. "Ver grafo" abre el mapa del caso
// (app/grafo.tsx); exportar el informe todavía avisa "pronto".
export default function DetalleCaso() {
  const { top, bottom } = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [pestana, setPestana] = useState<Pestana>('resumen');
  const puedeEditar = usePuedeEditar('casos');
  const consulta = useQuery({ queryKey: CLAVES_CASOS.uno(id), queryFn: () => consultarCaso(id) });
  const estado = usePantallaDeEstado(consulta, { onVolver: volver });
  if (estado) return estado;
  const caso = consulta.data;

  return (
    <View style={{ flex: 1, paddingTop: top + spacing.xs, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <View
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: spacing.md, paddingBottom: spacing.sm }}>
        <BotonVolver respaldo="/casos" />
        <View style={{ flex: 1 }} />
        {puedeEditar && caso && (
          <BotonCircular
            icono="lapiz"
            accessibilityLabel={t`Editar caso`}
            onPress={() => router.push({ pathname: '/caso/editar/[id]', params: { id: caso.id } })}
          />
        )}
        <BotonCircular
          icono="descargar"
          accessibilityLabel={t`Exportar informe, llega pronto`}
          onPress={() => avisar(t`Exportar informe: llega pronto`)}
        />
      </View>

      {!caso ? (
        <Texto variante="nota" style={{ padding: spacing.lg }}>
          {t`Cargando…`}
        </Texto>
      ) : (
        <>
          <ScrollView contentContainerStyle={{ gap: 14, paddingHorizontal: spacing.md, paddingBottom: spacing.xl }}>
            <Cabecera caso={caso} />
            <SelectorPestanas
              opciones={PESTANAS}
              valor={pestana}
              onCambiar={setPestana}
              accessibilityLabel={t`Secciones del caso`}
            />
            {pestana === 'resumen' && <Resumen caso={caso} />}
            {pestana === 'trazabilidad' && <Trazabilidad eventos={caso.eventos} />}
            {pestana === 'documentos' && <DocumentosDelCaso casoId={caso.id} />}
          </ScrollView>
          <View
            style={{
              flexDirection: 'row',
              gap: 10,
              paddingHorizontal: spacing.md,
              paddingTop: spacing.sm,
              paddingBottom: bottom + spacing.sm,
            }}>
            <Boton
              titulo={t`Ver grafo`}
              variante="blanco"
              icono="red"
              iconoAlInicio
              onPress={() => router.push({ pathname: '/grafo', params: { tipo: 'caso', id: caso.id } })}
              style={{ flex: 1 }}
            />
            <Boton
              titulo={t`Preguntar a la IA`}
              variante="morado"
              icono="chispa"
              iconoAlInicio
              onPress={() => router.push({ pathname: '/chat', params: { casoId: caso.id } })}
              style={{ flex: 1.4 }}
            />
          </View>
        </>
      )}
    </View>
  );
}

function Cabecera({ caso }: { caso: Caso }) {
  return (
    <View
      style={{
        gap: 10,
        padding: 18,
        borderRadius: 24,
        borderCurve: 'continuous',
        backgroundColor: colors.inverso,
        backgroundImage: gradients.fondoOscuro,
      }}>
      <EtiquetaEstado estado={caso.estado} sobreOscuro />
      <Texto variante="nota" style={{ color: colors.splash.texto }}>
        {t`Proceso`}{' '}{tituloMateria(caso.materia).toLowerCase()}{' '}{t`· N.º`}{' '}{caso.numero}
      </Texto>
      <Texto variante="titulo" accessibilityRole="header" style={{ color: colors.sobreOscuro, fontSize: 24 }}>
        {caso.titulo}
      </Texto>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Dato
          titulo={t`Cliente`}
          valor={caso.cliente?.nombre ?? t`Sin cliente`}
          onPress={caso.cliente ? () => router.push({ pathname: '/cliente/[id]', params: { id: caso.cliente!.id } }) : undefined}
        />
        <Dato titulo={t`Responsable`} valor={caso.responsable.nombre} />
      </View>
    </View>
  );
}

function Dato({ titulo, valor, onPress }: { titulo: string; valor: string; onPress?: () => void }) {
  return (
    <View style={{ flex: 1, gap: 2, padding: 10, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.08)' }}>
      <Texto variante="nota" style={{ color: colors.splash.tenue, fontSize: 11 }}>
        {titulo}
      </Texto>
      <Texto
        variante="nota"
        numberOfLines={2}
        onPress={onPress}
        accessibilityRole={onPress ? 'link' : undefined}
        style={{ color: colors.sobreOscuro, fontFamily: fontFamily.bold, textDecorationLine: onPress ? 'underline' : 'none' }}>
        {valor}
      </Texto>
    </View>
  );
}

function Resumen({ caso }: { caso: Caso }) {
  const filas: [string, string][] = [
    [t`Materia`, tituloMateria(caso.materia)],
    [t`N.º de proceso judicial`, caso.numeroJudicial ?? t`Sin número todavía`],
    [t`Creado`, fechaCorta(caso.creadoEn)],
  ];
  return (
    <View style={{ gap: 12 }}>
      {caso.proximoPlazo && (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            padding: 14,
            borderRadius: 18,
            backgroundColor: colors.tonos.rosa.fondo,
          }}>
          <Icono nombre="reloj" tamano={18} color={colors.tonos.rosa.color} />
          <View style={{ flex: 1 }}>
            <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold, fontSize: 14 }}>
              {caso.proximoPlazo.titulo}
            </Texto>
            <Texto variante="nota" style={{ color: colors.tonos.rosa.color }}>
              {textoPlazo(caso.proximoPlazo.fecha)} · {fechaCorta(caso.proximoPlazo.fecha)}
            </Texto>
          </View>
        </View>
      )}
      <View style={{ gap: 6, padding: 14, borderRadius: 18, backgroundColor: colors.superficie }}>
        <Texto variante="etiqueta">{t`Hechos y pretensión`}</Texto>
        <Texto variante="subtitulo" selectable>
          {caso.descripcion ?? t`Sin descripción.`}
        </Texto>
      </View>
      <View style={{ padding: 14, gap: 10, borderRadius: 18, backgroundColor: colors.superficie }}>
        {filas.map(([titulo, valor]) => (
          <View key={titulo} style={{ flexDirection: 'row', gap: 10 }}>
            <Texto variante="nota" style={{ flex: 1 }}>
              {titulo}
            </Texto>
            <Texto
              variante="nota"
              selectable
              style={{ flex: 1.4, textAlign: 'right', color: colors.texto, fontFamily: fontFamily.bold }}>
              {valor}
            </Texto>
          </View>
        ))}
      </View>
    </View>
  );
}

function Trazabilidad({ eventos }: { eventos: EventoCaso[] }) {
  return (
    <View style={{ padding: 14, borderRadius: 18, backgroundColor: colors.superficie }}>
      {eventos.map((e, i) => (
        <View key={e.id} style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ alignItems: 'center', width: 12 }}>
            <View style={{ width: 12, height: 12, marginTop: 3, borderRadius: 6, backgroundColor: COLOR_EVENTO[e.tipo] }} />
            {i < eventos.length - 1 && <View style={{ flex: 1, width: 2, backgroundColor: colors.superficieSuave }} />}
          </View>
          <View style={{ flex: 1, gap: 2, paddingBottom: 16 }}>
            <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold, fontSize: 14 }}>
              {e.titulo}
            </Texto>
            {e.detalle && <Texto variante="nota">{e.detalle}</Texto>}
            <Texto variante="nota" style={{ fontSize: 11 }}>
              {[fechaCorta(e.fecha), e.autor].filter(Boolean).join(' · ')}
            </Texto>
          </View>
        </View>
      ))}
    </View>
  );
}

/** Documentos del caso y "Subir documento" (va directo a este caso). */
function DocumentosDelCaso({ casoId }: { casoId: string }) {
  const puedeSubir = usePuedeEditar('documentos');
  const subir = useSubirDocumento({ casoId });
  // Si su rol no ve documentos, la pestaña lo dice sin mandar a "No tienes permiso".
  const documentos = useQuery({
    queryKey: CLAVES_DOCUMENTOS.delCaso(casoId),
    queryFn: () => consultarDocumentos(casoId),
    meta: { accesoPropio: true },
  });
  return (
    <View style={{ gap: 10 }}>
      {documentos.isError && (
        <Texto variante="nota" style={{ textAlign: 'center', paddingVertical: spacing.md }}>
          {t`No se pudieron ver los documentos del caso.`}
        </Texto>
      )}
      {documentos.data?.length === 0 && (
        <View style={{ alignItems: 'center', gap: 6, padding: spacing.lg, borderRadius: 18, backgroundColor: colors.superficie }}>
          <Icono nombre="documento" tamano={26} color={colors.acento} />
          <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold }}>
            {t`Aún no hay documentos`}
          </Texto>
        </View>
      )}
      {documentos.data?.map((d) => (
        <FilaDocumento key={d.id} documento={d} />
      ))}
      {puedeSubir && (
        <Boton
          titulo={t`Subir documento`}
          variante="blanco"
          icono="clip"
          iconoAlInicio
          cargando={subir.subiendo}
          onPress={() => void subir.elegir()}
        />
      )}
    </View>
  );
}
