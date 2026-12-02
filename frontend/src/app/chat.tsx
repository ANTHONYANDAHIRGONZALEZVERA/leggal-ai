import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { avisarFallo } from '@/features/administracion/use-acciones';
import { CLAVES_ASISTENTE, consultarConversacion, crearConversacion, enviarMensaje } from '@/features/asistente/api';
import type { AccionSugerida, Conversacion, Mensaje } from '@/features/asistente/contrato';
import { AVISO_VOZ, Burbuja, PREGUNTA_ACCION } from '@/features/asistente/piezas';
import { InsigniaArchivo } from '@/features/documentos/piezas';
import { avisar } from '@/services/avisos';
import { colors, fontFamily, gradients, spacing, type } from '@/theme';

const volver = () => (router.canGoBack() ? router.back() : router.replace('/inicio'));

/** Ideas para empezar, según de qué se está hablando. */
function sugerencias(c: Conversacion | undefined) {
  if (c?.documento) return ['Resume el documento y extrae las fechas clave', '¿Qué riesgos ves?', 'Redacta una notificación'];
  if (c?.caso) return ['¿Qué plazos tiene este caso?', 'Resume el caso', 'Redacta una notificación'];
  return ['¿Qué audiencias tengo esta semana?', 'Redacta una notificación', '¿Qué puedes hacer?'];
}

// "Asistente jurídico" (diseño Chat). Con ?id= retoma una conversación del
// historial; si no, crea una nueva con el contexto que llegue (?casoId=,
// ?documentoId=) y, con ?pregunta=, la envía sola. La respuesta llega entera
// (sin streaming por ahora) y siempre con el aviso de que requiere revisión.
export default function Chat() {
  const { id, casoId, documentoId, pregunta } = useLocalSearchParams<{
    id?: string;
    casoId?: string;
    documentoId?: string;
    pregunta?: string;
  }>();
  const cliente = useQueryClient();
  const crear = useMutation({
    mutationFn: () => crearConversacion({ casoId: casoId ?? null, documentoId: documentoId ?? null }),
    onSuccess: (c) => cliente.setQueryData(CLAVES_ASISTENTE.una(c.id), c),
  });
  useEffect(() => {
    if (!id) crear.mutate();
    // Una sola vez al abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const conversacionId = id ?? crear.data?.id;
  const consulta = useQuery({
    queryKey: CLAVES_ASISTENTE.una(conversacionId ?? ''),
    queryFn: () => consultarConversacion(conversacionId!),
    enabled: !!conversacionId,
  });
  const estado = usePantallaDeEstado(
    crear.isError
      ? { data: undefined, isError: true, error: crear.error, isFetching: crear.isPending, refetch: () => crear.mutate() }
      : consulta,
    {
      onVolver: volver,
    },
  );
  if (estado) return estado;
  return <Conversar conversacion={consulta.data} preguntaInicial={id ? undefined : pregunta} />;
}

function Conversar({ conversacion, preguntaInicial }: { conversacion: Conversacion | undefined; preguntaInicial?: string }) {
  const { top, bottom } = useSafeAreaInsets();
  const cliente = useQueryClient();
  const [texto, setTexto] = useState('');
  const lista = useRef<FlatList<Mensaje>>(null);
  const enviada = useRef(false);

  const enviar = useMutation({
    mutationFn: (pregunta: string) => enviarMensaje(conversacion!.id, pregunta),
    onMutate: (pregunta) => {
      // La pregunta aparece enseguida; la respuesta, cuando llega.
      const provisional: Mensaje = {
        id: `local-${Date.now()}`,
        rol: 'persona',
        texto: pregunta,
        creadoEn: new Date().toISOString(),
        respuesta: null,
      };
      cliente.setQueryData<Conversacion>(
        CLAVES_ASISTENTE.una(conversacion!.id),
        (c) => c && { ...c, mensajes: [...c.mensajes, provisional] },
      );
      setTexto('');
      return { provisional, pregunta };
    },
    onSuccess: ({ mensajes, conversacion: resumen }, _p, ctx) => {
      cliente.setQueryData<Conversacion>(
        CLAVES_ASISTENTE.una(resumen.id),
        (c) =>
          c && {
            ...c,
            titulo: resumen.titulo,
            tipo: resumen.tipo,
            mensajes: [...c.mensajes.filter((m) => m.id !== ctx?.provisional.id), ...mensajes],
          },
      );
      void cliente.invalidateQueries({ queryKey: CLAVES_ASISTENTE.lista });
    },
    onError: (error, _p, ctx) => {
      cliente.setQueryData<Conversacion>(
        CLAVES_ASISTENTE.una(conversacion!.id),
        (c) => c && { ...c, mensajes: c.mensajes.filter((m) => m.id !== ctx?.provisional.id) },
      );
      // Lo escrito no se pierde.
      if (ctx) setTexto(ctx.pregunta);
      avisarFallo(error);
    },
  });

  useEffect(() => {
    if (conversacion && preguntaInicial && !enviada.current) {
      enviada.current = true;
      enviar.mutate(preguntaInicial);
    }
  }, [conversacion, preguntaInicial, enviar]);

  const preguntar = (t: string) => {
    const limpio = t.trim();
    if (!limpio || !conversacion || enviar.isPending) return;
    enviar.mutate(limpio);
  };
  const alAccion = (a: AccionSugerida) => {
    if (a === 'crear_actividad')
      router.push({ pathname: '/actividad/nueva', params: conversacion?.caso ? { casoId: conversacion.caso.id } : {} });
    else preguntar(PREGUNTA_ACCION[a]);
  };

  const caso = conversacion?.caso;
  const contexto = caso ? `Contexto: Proceso ${caso.numero} · ${caso.titulo}` : 'Contexto: general';
  const mensajes = conversacion?.mensajes ?? [];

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
        renderItem={({ item }) => <Burbuja mensaje={item} onAccion={alAccion} />}
        onContentSizeChange={() => mensajes.length > 0 && lista.current?.scrollToEnd({ animated: true })}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={{ gap: 12, padding: spacing.md }}
        ListHeaderComponent={
          conversacion?.documento ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                padding: 10,
                borderRadius: 16,
                backgroundColor: colors.superficie,
              }}>
              <InsigniaArchivo tipo={conversacion.documento.tipo} tamano={36} />
              <View style={{ flex: 1 }}>
                <Texto variante="cuerpo" numberOfLines={1} style={{ fontFamily: fontFamily.bold, fontSize: 14 }}>
                  {conversacion.documento.nombre}
                </Texto>
                {conversacion.documento.paginas && <Texto variante="nota">{conversacion.documento.paginas} páginas</Texto>}
              </View>
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          conversacion && !enviar.isPending ? (
            <View style={{ gap: 8, paddingTop: spacing.lg }}>
              <Texto variante="nota" style={{ textAlign: 'center', paddingBottom: 4 }}>
                ¿En qué te ayudo?
              </Texto>
              {sugerencias(conversacion).map((s) => (
                <Presionable
                  key={s}
                  onPress={() => preguntar(s)}
                  style={{ padding: 12, borderRadius: 14, backgroundColor: colors.superficie }}>
                  <Texto variante="cuerpo" style={{ fontSize: 14 }}>
                    {s}
                  </Texto>
                </Presionable>
              ))}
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
            placeholder="Mensaje"
            placeholderTextColor={colors.textoSecundario}
            multiline
            maxLength={2000}
            value={texto}
            onChangeText={setTexto}
            editable={!!conversacion}
            style={[type.cuerpo, { maxHeight: 120, padding: 0 }]}
          />
        </View>
        {texto.trim() ? (
          <Presionable
            accessibilityLabel="Enviar"
            disabled={!conversacion || enviar.isPending}
            onPress={() => preguntar(texto)}
            style={{
              width: 48,
              height: 48,
              borderRadius: 16,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundImage: gradients.botonMorado,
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
