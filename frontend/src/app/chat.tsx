import { useMutation, useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BotonCircular } from '@/components/boton-circular';
import { BotonVolver } from '@/components/boton-volver';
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
import { AVISO_VOZ, Burbuja } from '@/features/asistente/piezas';
import { CLAVES_CASOS, consultarCaso } from '@/features/casos/api';
import { CLAVES_DOCUMENTOS, consultarDocumento } from '@/features/documentos/api';
import { InsigniaArchivo } from '@/features/documentos/piezas';
import { avisar } from '@/services/avisos';
import { colors, fontFamily, gradients, spacing, type } from '@/theme';

/** Ideas para empezar, según de qué se está hablando. */
function sugerencias(c: Conversacion) {
  if (c.documento) return ['Resume el documento y sus fechas clave', '¿Qué riesgos ves?', '¿Qué debería revisar primero?'];
  if (c.caso) return ['¿Qué plazos debo vigilar en este caso?', 'Resume el caso', '¿Qué pruebas conviene reunir?'];
  return [
    '¿Cuál es el plazo para apelar una sentencia civil?',
    '¿Qué requisitos tiene una demanda de alimentos?',
    '¿Qué puedes hacer?',
  ];
}

const nueva = (casoId?: string, documentoId?: string): Conversacion => ({
  id: idLocal('chat'),
  titulo: 'Nueva conversación',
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
  const cargandoContexto =
    (!!casoId && caso.isPending && !caso.isError) || (!!documentoId && documento.isPending && !documento.isError);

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

  const listo = !cargandoContexto && !enviar.isPending;
  const preguntar = (t: string) => {
    const limpio = t.trim();
    if (!limpio || !listo) return;
    enviar.mutate({ pregunta: limpio, antes: conversacion });
  };

  useEffect(() => {
    if (preguntaInicial && !cargandoContexto && !enviada.current) {
      enviada.current = true;
      preguntar(preguntaInicial);
    }
  });

  const { caso: ref, documento: doc } = refs;
  const { mensajes } = conversacion;
  const contexto = ref?.numero
    ? `Contexto: Proceso ${ref.numero} · ${ref.titulo}`
    : ref
      ? 'Contexto: cargando el caso…'
      : 'Contexto: general';

  return (
    <KeyboardAvoidingView
      behavior="padding"
      style={{ flex: 1, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="dark" />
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
        <View style={{ flex: 1 }}>
          <Texto variante="cuerpo" accessibilityRole="header" style={{ fontFamily: fontFamily.extrabold }}>
            Asistente jurídico
          </Texto>
          <Texto variante="nota" numberOfLines={1}>
            {contexto}
          </Texto>
        </View>
        <BotonCircular icono="reloj" accessibilityLabel="Historial de chats" onPress={() => router.push('/historial-chats')} />
      </View>

      <FlatList
        ref={lista}
        data={mensajes}
        keyExtractor={(m) => m.id}
        renderItem={({ item }) => <Burbuja mensaje={item} />}
        onContentSizeChange={() => mensajes.length > 0 && lista.current?.scrollToEnd({ animated: true })}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={{ gap: 12, padding: spacing.md }}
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
                {doc.paginas && <Texto variante="nota">{doc.paginas} páginas</Texto>}
              </View>
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          !enviar.isPending ? (
            <View style={{ gap: 8, paddingTop: spacing.lg }}>
              <Texto variante="nota" style={{ textAlign: 'center', paddingBottom: 4 }}>
                ¿En qué te ayudo?
              </Texto>
              {sugerencias(conversacion).map((s) => (
                <Presionable
                  key={s}
                  disabled={!listo}
                  onPress={() => preguntar(s)}
                  style={{ padding: 12, borderRadius: 14, backgroundColor: colors.superficie }}>
                  <Texto variante="cuerpo" style={{ fontSize: 14 }}>
                    {s}
                  </Texto>
                </Presionable>
              ))}
              <View style={{ flexDirection: 'row', gap: 8, paddingTop: 4 }}>
                <Herramienta
                  titulo="Redactar un escrito"
                  icono="lapiz"
                  onPress={() => router.push({ pathname: '/redactar', params: ref ? { casoId: ref.id } : {} })}
                />
                <Herramienta titulo="Analizar un documento" icono="documento" onPress={() => router.push('/analizar')} />
              </View>
            </View>
          ) : undefined
        }
        ListFooterComponent={
          enviar.isPending ? (
            <Texto variante="nota" accessibilityLiveRegion="polite">
              El asistente está escribiendo…
            </Texto>
          ) : undefined
        }
      />

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          gap: 8,
          paddingHorizontal: spacing.md,
          paddingTop: spacing.xs,
          paddingBottom: bottom + spacing.sm,
        }}>
        <View
          style={{
            flex: 1,
            minHeight: 48,
            justifyContent: 'center',
            paddingHorizontal: 14,
            paddingVertical: 8,
            borderRadius: 18,
            borderWidth: 1.5,
            borderColor: colors.borde,
            backgroundColor: colors.superficie,
          }}>
          <TextInput
            accessibilityLabel="Mensaje"
            placeholder={cargandoContexto ? 'Cargando el contexto…' : 'Mensaje'}
            placeholderTextColor={colors.textoSecundario}
            multiline
            maxLength={MAXIMOS_IA.consulta}
            value={texto}
            onChangeText={setTexto}
            style={[type.cuerpo, { maxHeight: 120, padding: 0 }]}
          />
        </View>
        {texto.trim() ? (
          <Presionable
            accessibilityLabel="Enviar"
            disabled={!listo}
            onPress={() => preguntar(texto)}
            style={{
              width: 48,
              height: 48,
              borderRadius: 16,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundImage: gradients.botonMorado,
              opacity: listo ? 1 : 0.5,
            }}>
            <Icono nombre="flecha" tamano={18} color={colors.sobreOscuro} />
          </Presionable>
        ) : (
          <Presionable
            accessibilityLabel="Hablar"
            onPress={() => avisar(AVISO_VOZ)}
            style={{
              width: 48,
              height: 48,
              borderRadius: 16,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.texto,
            }}>
            <Icono nombre="microfono" tamano={18} color={colors.sobreOscuro} />
          </Presionable>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

function Herramienta({ titulo, icono, onPress }: { titulo: string; icono: 'lapiz' | 'documento'; onPress: () => void }) {
  return (
    <Presionable
      onPress={onPress}
      style={{
        flex: 1,
        gap: 8,
        padding: 12,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: colors.borde,
        backgroundColor: colors.superficie,
      }}>
      <Icono nombre={icono} tamano={18} color={colors.tonos.violeta.color} />
      <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold, fontSize: 13 }}>
        {titulo}
      </Texto>
    </Presionable>
  );
}
