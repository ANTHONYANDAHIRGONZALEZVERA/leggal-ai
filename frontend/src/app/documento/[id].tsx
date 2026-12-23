import { t } from '@lingui/core/macro';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Boton } from '@/components/boton';
import { BotonCircular } from '@/components/boton-circular';
import { BotonVolver } from '@/components/boton-volver';
import { HojaOpciones } from '@/components/hoja-opciones';
import { Icono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { avisarFallo } from '@/features/administracion/use-acciones';
import { usePuedeEditar } from '@/features/administracion/use-puede';
import { CLAVES_CASOS, consultarCasos } from '@/features/casos/api';
import { fechaCorta } from '@/features/casos/esquemas';
import { AvisoIaDocumentos } from '@/features/cuenta/aviso-ia-documentos';
import { useIaConDocumentos } from '@/features/cuenta/use-ia-con-documentos';
import { analizarDocumento, CLAVES_DOCUMENTOS, consultarDocumento, revisarDocumento } from '@/features/documentos/api';
import { CLAVES_REVISION } from '@/features/revision/api';
import type { Documento } from '@/features/documentos/contrato';
import { textoTamano } from '@/features/documentos/esquemas';
import { EtiquetaEstadoDocumento, InsigniaArchivo } from '@/features/documentos/piezas';
import { avisar } from '@/services/avisos';
import { colors, fontFamily, gradients, spacing, type } from '@/theme';

const volver = () => (router.canGoBack() ? router.back() : router.replace('/docs'));
// Función y no constante: así toma los colores del tema que esté puesto.
const coloresDato = () => [colors.acento, colors.verdeAzulado, colors.tonos.rosa.color, colors.tonos.ambar.color];

// "Análisis de documento" (diseños Documento y DocVisor): qué es, de qué caso
// y lo que la IA extrajo. Lo extraído queda "Pendiente de revisión" hasta que
// un abogado o administrador lo apruebe (puede corregirlo antes) y lo vincule
// a un caso. Ver el archivo en la app llega después: hoy avisa "pronto".
export default function DetalleDocumento() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const consulta = useQuery({ queryKey: CLAVES_DOCUMENTOS.uno(id), queryFn: () => consultarDocumento(id) });
  const estado = usePantallaDeEstado(consulta, { onVolver: volver });
  if (estado) return estado;
  return consulta.data ? <Contenido documento={consulta.data} /> : <View style={{ flex: 1, backgroundColor: colors.fondo }} />;
}

function Contenido({ documento }: { documento: Documento }) {
  const { top, bottom } = useSafeAreaInsets();
  const cliente = useQueryClient();
  const puedeEditar = usePuedeEditar('documentos');
  const puedeAprobar = usePuedeEditar('aprobar_ia');
  // Sin "IA con mis documentos" no se analiza ni se pregunta; lo ya extraído se sigue viendo.
  const permisoIa = useIaConDocumentos();
  const [corrigiendo, setCorrigiendo] = useState(false);
  const [valores, setValores] = useState<Record<string, string>>({});
  const [casoId, setCasoId] = useState<string | null>(documento.caso?.id ?? null);
  const [eligiendoCaso, setEligiendoCaso] = useState(false);
  const casos = useQuery({
    queryKey: CLAVES_CASOS.lista,
    queryFn: consultarCasos,
    enabled: eligiendoCaso,
    meta: { accesoPropio: true },
  });

  const guardar = (doc: Documento) => {
    cliente.setQueryData(CLAVES_DOCUMENTOS.uno(doc.id), doc);
    void cliente.invalidateQueries({ queryKey: ['documentos'] });
    void cliente.invalidateQueries({ queryKey: ['casos'] });
    // Analizarlo lo suma a la bandeja de revisión; aprobarlo lo saca de pendientes.
    void cliente.invalidateQueries({ queryKey: CLAVES_REVISION.todas });
  };
  const analizar = useMutation({ mutationFn: () => analizarDocumento(documento.id), onSuccess: guardar, onError: avisarFallo });
  const aprobar = useMutation({
    mutationFn: () =>
      revisarDocumento(documento.id, {
        datos: documento.datos.map((d) => ({ clave: d.clave, valor: valores[d.clave] ?? d.valor })),
        casoId,
      }),
    onSuccess: (doc) => {
      guardar(doc);
      setCorrigiendo(false);
      avisar(doc.caso ? t`Datos aprobados y vinculados al caso ${doc.caso.numero}` : t`Datos aprobados`, 'exito');
    },
    onError: avisarFallo,
  });

  const casoElegido = casoId === documento.caso?.id ? documento.caso : casos.data?.find((c) => c.id === casoId);
  const detalle = [
    documento.caso && t`Proceso ${documento.caso.numero}`,
    documento.paginas && t`${documento.paginas} páginas`,
    textoTamano(documento.tamano),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={{ flex: 1, paddingTop: top + spacing.xs, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <View
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: spacing.md, paddingBottom: spacing.sm }}>
        <BotonVolver respaldo="/docs" />
        <View style={{ flex: 1 }} />
        {!permisoIa.bloqueado && (
          <BotonCircular
            icono="chispa"
            accessibilityLabel={t`Preguntar a la IA sobre este documento`}
            onPress={() => router.push({ pathname: '/chat', params: { documentoId: documento.id } })}
          />
        )}
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 14, paddingHorizontal: spacing.md, paddingBottom: bottom + spacing.xl }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <InsigniaArchivo tipo={documento.tipo} tamano={56} />
          <View style={{ flex: 1, gap: 2 }}>
            <Texto variante="titulo" accessibilityRole="header" numberOfLines={2} style={{ fontSize: 22 }}>
              {documento.nombre}
            </Texto>
            <Texto variante="nota">{detalle}</Texto>
            <Texto variante="nota">
              {t`Subido por`}{' '}{documento.subidoPor.nombre} · {fechaCorta(documento.subidoEn)}
            </Texto>
          </View>
        </View>

        <Boton
          titulo={t`Ver documento`}
          variante="blanco"
          icono="documento"
          iconoAlInicio
          onPress={() => avisar(t`El visor de documentos llega pronto`)}
        />

        <AvisoIaDocumentos permiso={permisoIa} />

        {documento.estado === 'sin_analizar' ? (
          <View style={{ gap: 10, padding: 16, borderRadius: 18, backgroundColor: colors.superficie }}>
            <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold }}>
              {t`Aún no fue analizado`}
            </Texto>
            <Texto variante="nota">
              {t`La IA lee el documento y extrae partes, fechas, pretensión y cuantía para que las revises.`}
            </Texto>
            {puedeEditar && permisoIa.permitido && (
              <Boton
                titulo={t`Analizar con IA`}
                variante="morado"
                icono="chispa"
                iconoAlInicio
                cargando={analizar.isPending}
                onPress={() => analizar.mutate()}
              />
            )}
          </View>
        ) : (
          <View style={{ gap: 12, padding: 16, borderRadius: 18, backgroundColor: colors.superficie }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Texto variante="cuerpo" accessibilityRole="header" style={{ flex: 1, fontFamily: fontFamily.bold }}>
                {t`Datos extraídos`}
              </Texto>
              {documento.estado === 'pendiente' ? (
                <Texto variante="nota" style={{ color: colors.tonos.ambar.texto, fontFamily: fontFamily.bold }}>
                  {t`Pendiente de revisión`}
                </Texto>
              ) : (
                <EtiquetaEstadoDocumento estado="analizado" />
              )}
            </View>
            {documento.resumen && (
              <Texto variante="subtitulo" selectable>
                {documento.resumen}
              </Texto>
            )}
            {documento.datos.map((d, i) => (
              <View key={d.clave} style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ width: 4, borderRadius: 2, backgroundColor: coloresDato()[i % 4] }} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Texto variante="nota">{d.titulo}</Texto>
                  {corrigiendo ? (
                    <TextInput
                      accessibilityLabel={d.titulo}
                      value={valores[d.clave] ?? d.valor}
                      onChangeText={(t) => setValores((v) => ({ ...v, [d.clave]: t }))}
                      style={[
                        type.cuerpo,
                        {
                          paddingVertical: 6,
                          paddingHorizontal: 10,
                          borderRadius: 10,
                          borderWidth: 1.5,
                          borderColor: colors.borde,
                        },
                      ]}
                    />
                  ) : (
                    <Texto variante="cuerpo" selectable style={{ fontFamily: fontFamily.bold, fontSize: 14 }}>
                      {d.valor}
                    </Texto>
                  )}
                </View>
              </View>
            ))}
            {documento.revisadoPor && documento.estado === 'analizado' && (
              <Texto variante="nota">
                {t`Aprobado por`}{' '}{documento.revisadoPor.nombre}
                {documento.revisadoEn ? ` · ${fechaCorta(documento.revisadoEn)}` : ''}
              </Texto>
            )}
            <Texto variante="nota" style={{ fontSize: 11 }}>
              {t`Extraído por IA. Revísalo antes de usarlo.`}
            </Texto>
          </View>
        )}

        {documento.estado === 'pendiente' && puedeAprobar && (
          <View style={{ gap: 10 }}>
            <Presionable
              accessibilityLabel={casoElegido ? t`Caso vinculado: Proceso ${casoElegido.numero}. Cambiar` : t`Caso vinculado: sin caso. Cambiar`}
              onPress={() => setEligiendoCaso(true)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                padding: 14,
                borderRadius: 16,
                backgroundColor: colors.superficie,
              }}>
              <Icono nombre="carpeta" tamano={18} color={colors.acento} />
              <Texto variante="cuerpo" numberOfLines={1} style={{ flex: 1, fontSize: 14 }}>
                {casoElegido ? t`Proceso ${casoElegido.numero} · ${casoElegido.titulo}` : t`Sin caso vinculado`}
              </Texto>
              <Icono nombre="abajo" tamano={16} color={colors.textoSecundario} />
            </Presionable>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Boton
                titulo={corrigiendo ? t`Listo` : t`Corregir`}
                variante="blanco"
                icono="lapiz"
                iconoAlInicio
                onPress={() => setCorrigiendo(!corrigiendo)}
                style={{ flex: 1 }}
              />
              <Boton
                titulo={t`Aprobar y vincular`}
                cargando={aprobar.isPending}
                onPress={() => aprobar.mutate()}
                style={{ flex: 1.4 }}
              />
            </View>
          </View>
        )}
      </ScrollView>

      <HojaOpciones
        visible={eligiendoCaso}
        onCerrar={() => setEligiendoCaso(false)}
        titulo={t`Caso`}
        opciones={[
          ...(casos.data ?? []).map((c) => ({
            titulo: t`N.º ${c.numero} · ${c.titulo}`,
            elegida: c.id === casoId,
            onPress: () => {
              setCasoId(c.id);
              setEligiendoCaso(false);
            },
          })),
          {
            titulo: t`Sin caso`,
            elegida: casoId === null,
            onPress: () => {
              setCasoId(null);
              setEligiendoCaso(false);
            },
          },
        ]}
      />
    </View>
  );
}
