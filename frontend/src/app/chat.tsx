import { t } from '@lingui/core/macro';
import { useMutation, useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BotonVolver } from '@/components/boton-volver';
import { Esfera } from '@/components/esfera';
import { Icono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { avisarFallo } from '@/features/administracion/use-acciones';
import { consultarIa } from '@/features/asistente/api';
import { armarContexto } from '@/features/asistente/contexto';
import { MAXIMOS_IA, type Conversacion, type Mensaje } from '@/features/asistente/contrato';
import {
  historialParaEnviar,
  idLocal,
  tituloDe,
  useConversaciones,
  useCuentaAsistente,
  useHistorialAsistente,
} from '@/features/asistente/historial-local';
import { HojaAnalizar } from '@/features/asistente/hoja-analizar';
import { Burbuja } from '@/features/asistente/piezas';
import { CLAVES_CASOS, consultarCaso } from '@/features/casos/api';
import { AvisoIaDocumentos } from '@/features/cuenta/aviso-ia-documentos';
import { useIaConDocumentos } from '@/features/cuenta/use-ia-con-documentos';
import { CLAVES_DOCUMENTOS, consultarDocumento } from '@/features/documentos/api';
import { InsigniaArchivo } from '@/features/documentos/piezas';
import { ModalPermisoMicrofono } from '@/features/microfono/modal-permiso';
import { useMicrofono } from '@/features/microfono/use-microfono';
import { useSesion } from '@/services/sesion';
import { colors, destacado, fontFamily, gradients, spacing, type } from '@/theme';
import { primerNombre } from '@/utils/texto';

/** Ideas para empezar, según de qué se está hablando. */
function sugerencias(c: Conversacion) {
  if (c.documento)
    return [t`Resume el documento y sus fechas clave`, t`¿Qué riesgos ves?`, t`¿Qué debería revisar primero?`];
  if (c.caso) return [t`¿Qué plazos debo vigilar en este caso?`, t`Resume el caso`, t`¿Qué pruebas conviene reunir?`];
  return [
    t`¿Cuál es el plazo para apelar una sentencia civil?`,
    t`¿Qué requisitos tiene una demanda de alimentos?`,
    t`¿Qué puedes hacer?`,
  ];
}

/** Atajos sobre la barra cuando ya hay conversación: seguir sin escribir. */
const seguir = () => [t`Resúmelo en puntos`, t`¿Qué plazos aplican?`, t`¿Qué base legal tiene?`];

const nueva = (casoId?: string, documentoId?: string): Conversacion => ({
  id: idLocal('chat'),
  titulo: t`Nueva conversación`,
  tipo: documentoId ? 'documento' : 'texto',
  caso: null,
  documento: null,
  actualizadaEn: new Date().toISOString(),
  mensajes: [],
  redaccion: null,
  // Las referencias se completan cuando llegan el caso o el documento.
  ...(casoId && { caso: { id: casoId, numero: '', titulo: '' } }),
  ...(documentoId && { documento: { id: documentoId, nombre: '', tipo: 'pdf' as const, paginas: null } }),
});

// "Asistente jurídico" (diseño Chat), con /ia/consultar (docs/api/ia.md). El
// servidor no guarda nada: la conversación vive en el teléfono y viaja en
// `historial`. Con ?id= retoma una del historial; con ?casoId= o
// ?documentoId= manda sus datos como `contexto`; con ?pregunta= la envía sola.
export default function Chat() {
  const { id, casoId, documentoId, pregunta } = useLocalSearchParams<{
    id?: string;
    casoId?: string;
    documentoId?: string;
    pregunta?: string;
  }>();
  const guardadas = useConversaciones();
  // Se fija al abrir: lo que cambie después lo maneja la propia pantalla.
  const [inicial] = useState(() => guardadas.find((c) => c.id === id) ?? nueva(casoId, documentoId));
  return <Conversar inicial={inicial} preguntaInicial={id ? undefined : pregunta} />;
}

function Conversar({ inicial, preguntaInicial }: { inicial: Conversacion; preguntaInicial?: string }) {
  const { top, bottom } = useSafeAreaInsets();
  const cuenta = useCuentaAsistente();
  const guardar = useHistorialAsistente((s) => s.guardar);
  const [conversacion, setConversacion] = useState(inicial);
  const [texto, setTexto] = useState('');
  const lista = useRef<FlatList<Mensaje>>(null);
  const enviada = useRef(false);
  // Micrófono: la primera vez explica y pide el permiso; con permiso abre la voz.
  const microfono = useMicrofono({ alTenerPermiso: () => router.push('/voz') });
  // Analizar un documento: hoja encima del chat (subir un archivo o pegar el texto).
  const [hojaAnalizar, setHojaAnalizar] = useState(false);

  // Los datos del caso o del documento van como contexto. Si no se pueden
  // leer (sin permiso, sin red), se pregunta igual, sin ellos.
  const casoId = conversacion.caso?.id;
  const documentoId = conversacion.documento?.id;
  const caso = useQuery({
    queryKey: CLAVES_CASOS.uno(casoId ?? ''),
    queryFn: () => consultarCaso(casoId!),
    enabled: !!casoId,
    meta: { accesoPropio: true },
  });
  const documento = useQuery({
    queryKey: CLAVES_DOCUMENTOS.uno(documentoId ?? ''),
    queryFn: () => consultarDocumento(documentoId!),
    enabled: !!documentoId,
    meta: { accesoPropio: true },
  });
  // Sobre un documento solo se pregunta con "IA con mis documentos" encendido:
  // se bloquea la conversación entera, porque las respuestas anteriores (que
  // viajan en `historial`) también hablan de lo que dice el documento.
  const permisoIa = useIaConDocumentos();
  const sinPermisoIa = !!documentoId && permisoIa.bloqueado;
  const cargandoContexto =
    (!!casoId && caso.isPending && !caso.isError) ||
    (!!documentoId && (permisoIa.cargando || (documento.isPending && !documento.isError)));

  // Cómo se llaman el caso y el documento, en cuanto llegan (se guardan así en el historial).
  const c = caso.data;
  const d = documento.data;
  const refs = {
    caso: c ? { id: c.id, numero: c.numero, titulo: c.titulo } : (d?.caso ?? conversacion.caso),
    documento: d ? { id: d.id, nombre: d.nombre, tipo: d.tipo, paginas: d.paginas } : conversacion.documento,
  };

  const enviar = useMutation({
    mutationFn: ({ pregunta, antes }: { pregunta: string; antes: Conversacion }) =>
      consultarIa({
        consulta: pregunta,
        contexto: armarContexto(caso.data, documento.data),
        ...(antes.mensajes.length > 0 && { historial: historialParaEnviar(antes) }),
      }),
    onMutate: ({ pregunta, antes }) => {
      // La pregunta aparece enseguida; la respuesta, cuando llega.
      const mia: Mensaje = {
        id: idLocal('msg'),
        rol: 'persona',
        texto: pregunta,
        creadoEn: new Date().toISOString(),
        advertencia: null,
      };
      setConversacion({ ...antes, mensajes: [...antes.mensajes, mia] });
      setTexto('');
      return { mia };
    },
    onSuccess: (r, { pregunta, antes }, ctx) => {
      const ahora = new Date().toISOString();
      const respuesta: Mensaje = {
        id: idLocal('msg'),
        rol: 'asistente',
        texto: r.respuesta,
        creadoEn: ahora,
        advertencia: r.advertenciaLegal,
      };
      const final: Conversacion = {
        ...antes,
        // TanStack Query llama al onSuccess del último render: refs ya trae lo que llegó.
        ...refs,
        titulo: antes.mensajes.length ? antes.titulo : tituloDe(pregunta),
        actualizadaEn: ahora,
        mensajes: [...antes.mensajes, ctx!.mia, respuesta],
      };
      setConversacion(final);
      if (cuenta) guardar(cuenta, final);
    },
    onError: (error, { pregunta, antes }) => {
      setConversacion(antes);
      // Lo escrito no se pierde.
      setTexto(pregunta);
      avisarFallo(error);
    },
  });

  const listo = !cargandoContexto && !sinPermisoIa && !enviar.isPending;
  const preguntar = (t: string) => {
    const limpio = t.trim();
    if (!limpio || !listo) return;
    enviar.mutate({ pregunta: limpio, antes: conversacion });
  };

  useEffect(() => {
    if (preguntaInicial && listo && !enviada.current) {
      enviada.current = true;
      preguntar(preguntaInicial);
    }
  });

  const { caso: ref, documento: doc } = refs;
  const { mensajes } = conversacion;
  const nombre = primerNombre(useSesion((s) => s.usuario?.nombreVisible ?? s.usuario?.nombre ?? ''));
  const contexto = ref?.numero
    ? t`Contexto: Proceso ${ref.numero} · ${ref.titulo}`
    : ref
      ? t`Contexto: cargando el caso…`
      : t`Contexto: general`;

  return (
    <KeyboardAvoidingView
      behavior="padding"
      style={{ flex: 1, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingTop: top + spacing.xs,
          paddingHorizontal: spacing.md,
          paddingBottom: spacing.sm,
        }}>
        <BotonVolver respaldo="/inicio" />
        {/* Quieta: en la cabecera se ve todo el rato y no vale lo que cuesta animarla. */}
        <Esfera ancho={34} alto={34} pausada />
        <View style={{ flex: 1 }}>
          <Texto variante="cuerpo" accessibilityRole="header" style={{ fontFamily: fontFamily.extrabold }}>
            {t`Asistente jurídico`}
          </Texto>
          <Texto variante="nota" numberOfLines={1} style={{ color: colors.acento }}>
            {contexto}
          </Texto>
        </View>
        {/* El historial de chats está oculto hasta nuevo aviso (la pantalla sigue en historial-chats.tsx). */}
      </View>

      <View style={{ flex: 1 }}>
        <MarcaDeAgua />
        <FlatList
          ref={lista}
          data={mensajes}
          keyExtractor={(m) => m.id}
          renderItem={({ item }) => <Burbuja mensaje={item} />}
          onContentSizeChange={() => mensajes.length > 0 && lista.current?.scrollToEnd({ animated: true })}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          contentContainerStyle={{ flexGrow: 1, gap: 12, padding: spacing.md }}
          ListHeaderComponent={
            doc?.nombre ? (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  padding: 10,
                  borderRadius: 16,
                  backgroundColor: colors.superficie,
                }}>
                <InsigniaArchivo tipo={doc.tipo} tamano={36} />
                <View style={{ flex: 1 }}>
                  <Texto variante="cuerpo" numberOfLines={1} style={{ fontFamily: fontFamily.bold, fontSize: 14 }}>
                    {doc.nombre}
                  </Texto>
                  {doc.paginas && <Texto variante="nota">{t`${doc.paginas} páginas`}</Texto>}
                </View>
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            !enviar.isPending ? (
              <Bienvenida
                nombre={nombre}
                sugerencias={sugerencias(conversacion)}
                listo={listo}
                onPreguntar={preguntar}
                onRedactar={() => router.push({ pathname: '/redactar', params: ref ? { casoId: ref.id } : {} })}
                onAnalizar={() => setHojaAnalizar(true)}
              />
            ) : undefined
          }
          ListFooterComponent={
            enviar.isPending ? (
              <Texto variante="nota" accessibilityLiveRegion="polite">
                {t`El asistente está escribiendo…`}
              </Texto>
            ) : undefined
          }
        />
      </View>

      {mensajes.length > 0 && !enviar.isPending && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          style={{ flexGrow: 0 }}
          contentContainerStyle={{ gap: 8, paddingHorizontal: spacing.md, paddingBottom: spacing.xs }}>
          {!sinPermisoIa && seguir().map((s) => <Atajo key={s} texto={s} onPress={() => preguntar(s)} />)}
          <Atajo
            texto={t`Redactar un escrito`}
            onPress={() => router.push({ pathname: '/redactar', params: ref ? { casoId: ref.id } : {} })}
          />
        </ScrollView>
      )}

      <View
        style={{ gap: spacing.xs, paddingHorizontal: spacing.md, paddingTop: spacing.xs, paddingBottom: bottom + spacing.sm }}>
        {sinPermisoIa && <AvisoIaDocumentos permiso={permisoIa} />}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'flex-end',
            gap: 6,
            padding: 6,
            borderRadius: 26,
            borderCurve: 'continuous',
            backgroundColor: colors.superficie,
            boxShadow: '0 6px 20px rgba(75, 47, 224, 0.10)',
          }}>
          <BotonBarra
            icono="clip"
            accessibilityLabel={t`Analizar un documento`}
            onPress={() => setHojaAnalizar(true)}
          />
          <View style={{ flex: 1, minHeight: 40, justifyContent: 'center', paddingHorizontal: 4, paddingVertical: 8 }}>
            <TextInput
              accessibilityLabel={t`Mensaje`}
              placeholder={cargandoContexto ? t`Cargando el contexto…` : t`Escribe o pregunta…`}
              placeholderTextColor={colors.textoSecundario}
              multiline
              maxLength={MAXIMOS_IA.consulta}
              value={texto}
              onChangeText={setTexto}
              style={[type.cuerpo, { maxHeight: 120, padding: 0 }]}
            />
          </View>
          {/* El micrófono siempre está; enviar aparece solo cuando hay algo escrito. */}
          <BotonBarra icono="microfono" accessibilityLabel={t`Hablar`} onPress={() => void microfono.tocar()} />
          {texto.trim() !== '' && (
            <Presionable
              accessibilityLabel={t`Enviar`}
              disabled={!listo}
              onPress={() => preguntar(texto)}
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundImage: gradients.botonMorado,
                opacity: listo ? 1 : 0.5,
              }}>
              <Icono nombre="flecha" tamano={18} color={colors.sobreOscuro} />
            </Presionable>
          )}
        </View>
      </View>
      <ModalPermisoMicrofono microfono={microfono} />
      <HojaAnalizar visible={hojaAnalizar} onCerrar={() => setHojaAnalizar(false)} />
    </KeyboardAvoidingView>
  );
}

// Marca de agua: "Leggal AI" tenue detrás de la conversación. Texto plano, sin
// Skia, y sin recibir toques: no cuesta nada aunque esté siempre a la vista.
function MarcaDeAgua() {
  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', opacity: 0.06 }}>
      <Text style={[type.marca, { fontSize: 56, color: colors.acento, transform: [{ rotate: '-18deg' }] }]}>
        {t`Leggal`}{' '}<Text style={[destacado, { fontSize: 64 }]}>AI</Text>
      </Text>
    </View>
  );
}

type PropsBienvenida = {
  nombre: string;
  sugerencias: string[];
  listo: boolean;
  onPreguntar: (texto: string) => void;
  onRedactar: () => void;
  onAnalizar: () => void;
};

// Lo que se ve antes de la primera pregunta: saludo, ideas para empezar, las
// herramientas y qué pasa con lo que se escribe.
function Bienvenida({ nombre, sugerencias, listo, onPreguntar, onRedactar, onAnalizar }: PropsBienvenida) {
  return (
    <View style={{ flex: 1, gap: spacing.md, paddingTop: spacing.sm }}>
      <View style={{ gap: 4 }}>
        <Text style={[type.titulo, { fontSize: 26 }]}>
          {nombre ? t`Hola, ${nombre}` : t`Hola`}
          {'\n'}
          <Text style={[destacado, { fontSize: 30 }]}>{t`¿en qué te ayudo?`}</Text>
        </Text>
        <Texto variante="subtitulo">
          {t`Pregunta sobre leyes, plazos o tus casos. Respondo con base en la normativa de Ecuador.`}
        </Texto>
      </View>

      <View style={{ gap: 8 }}>
        <Texto variante="seccion">{t`Prueba con`}</Texto>
        {sugerencias.map((s) => (
          <Presionable
            key={s}
            disabled={!listo}
            onPress={() => onPreguntar(s)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              padding: 12,
              borderRadius: 16,
              borderCurve: 'continuous',
              backgroundColor: colors.superficie,
            }}>
            <Icono nombre="chispa" tamano={14} color={colors.acento} />
            <Texto variante="cuerpo" style={{ flex: 1, fontSize: 14 }}>
              {s}
            </Texto>
          </Presionable>
        ))}
      </View>

      <View style={{ gap: 8 }}>
        <Texto variante="seccion">{t`Herramientas`}</Texto>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Herramienta
            titulo={t`Redactar un escrito`}
            detalle={t`Demandas, contratos, oficios`}
            icono="lapiz"
            onPress={onRedactar}
          />
          <Herramienta
            titulo={t`Analizar un documento`}
            detalle={t`Resumen, partes y riesgos`}
            icono="documento"
            onPress={onAnalizar}
          />
        </View>
      </View>

      <View
        style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 'auto', paddingTop: spacing.sm }}>
        <Icono nombre="escudo" tamano={14} color={colors.textoSecundario} />
        <Texto variante="nota" style={{ flex: 1 }}>
          {t`Las respuestas son de apoyo y no reemplazan la revisión de un abogado. Tus conversaciones se guardan solo en este teléfono.`}
        </Texto>
      </View>
    </View>
  );
}

function Herramienta({
  titulo,
  detalle,
  icono,
  onPress,
}: {
  titulo: string;
  detalle: string;
  icono: 'lapiz' | 'documento';
  onPress: () => void;
}) {
  return (
    <Presionable
      onPress={onPress}
      style={{
        flex: 1,
        gap: 6,
        padding: 12,
        borderRadius: 18,
        borderCurve: 'continuous',
        borderWidth: 1,
        borderColor: colors.borde,
        backgroundColor: colors.superficie,
      }}>
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: 10,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.tonos.violeta.fondo,
        }}>
        <Icono nombre={icono} tamano={16} color={colors.tonos.violeta.color} />
      </View>
      <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold, fontSize: 13 }}>
        {titulo}
      </Texto>
      <Texto variante="nota">{detalle}</Texto>
    </Presionable>
  );
}

function Atajo({ texto, onPress }: { texto: string; onPress: () => void }) {
  return (
    <Presionable
      onPress={onPress}
      style={{
        paddingHorizontal: 14,
        paddingVertical: 9,
        borderRadius: 16,
        borderCurve: 'continuous',
        backgroundColor: colors.superficie,
      }}>
      <Texto variante="chip" style={{ color: colors.texto }}>
        {texto}
      </Texto>
    </Presionable>
  );
}

function BotonBarra({
  icono,
  accessibilityLabel,
  onPress,
}: {
  icono: 'clip' | 'microfono';
  accessibilityLabel: string;
  onPress: () => void;
}) {
  return (
    <Presionable
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={{
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.tonos.violeta.fondo,
      }}>
      <Icono nombre={icono} tamano={18} color={colors.texto} />
    </Presionable>
  );
}
