import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, type ReactNode } from 'react';
import { BackHandler, KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Boton } from '@/components/boton';
import { BotonVolver } from '@/components/boton-volver';
import { CampoTexto } from '@/components/campo-texto';
import { Icono, type NombreIcono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { ChipFiltro } from '@/features/administracion/piezas';
import { avisarFallo } from '@/features/administracion/use-acciones';
import { usePuedeEditar } from '@/features/administracion/use-puede';
import { analizarConIa } from '@/features/asistente/api';
import { MAXIMOS_IA, type RespuestaAnalisis } from '@/features/asistente/contrato';
import { erroresDe, esquemaAnalisis, fechaAgendable, TIPOS_DOCUMENTO, type DatosAnalisis } from '@/features/asistente/esquemas';
import { AvisoRevision, Generando, TONO_RIESGO } from '@/features/asistente/piezas';
import { analizarDocumento } from '@/features/documentos/api';
import { useSubirDocumento } from '@/features/documentos/use-subir-documento';
import { colors, fontFamily, gradients, spacing } from '@/theme';

// "Análisis de documento": primero se elige cómo.
// - Subir un archivo (PDF, Word o foto): va por el módulo Documentos (subida en
//   3 pasos y POST /documents/:id/analyze) y termina en la pantalla del
//   documento, con lo extraído para corregir y aprobar. El servidor saca el
//   texto del archivo (en el teléfono funciona mal con fotos y escaneos).
// - Pegar el texto: /ia/analizar-documento (docs/api/ia.md). Resultado:
//   resumen, partes, fechas clave (que se pueden agendar), riesgos por nivel y
//   recomendaciones. No se guarda en el historial: traería el texto completo
//   del documento al teléfono.
export default function Analizar() {
  const [modo, setModo] = useState<'elegir' | 'texto'>('elegir');
  return modo === 'texto' ? <PegarTexto alVolver={() => setModo('elegir')} /> : <Elegir alPegar={() => setModo('texto')} />;
}

function Elegir({ alPegar }: { alPegar: () => void }) {
  const { top } = useSafeAreaInsets();
  const puedeSubir = usePuedeEditar('documentos');
  // Subido sin caso (se vincula al aprobarlo) y analizado enseguida. Si el
  // análisis falla, igual se abre el documento: ahí está "Analizar con IA".
  const analizar = useMutation({
    mutationFn: (id: string) => analizarDocumento(id),
    onError: (e) => avisarFallo(e),
    onSettled: (_d, _e, id) => router.replace({ pathname: '/documento/[id]', params: { id } }),
  });
  const subir = useSubirDocumento({ casoId: null, alSubir: (doc) => analizar.mutate(doc.id) });
  const ocupado = subir.subiendo || analizar.isPending;

  return (
    <View style={{ flex: 1, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="dark" />
      <Encabezado top={top} subtitulo="Sube un archivo o pega el texto" />
      <ScrollView contentContainerStyle={{ gap: spacing.md, padding: spacing.md }}>
        {ocupado ? (
          <Tarjeta>
            <Generando texto={subir.subiendo ? 'Subiendo el archivo…' : 'Analizando…'} />
          </Tarjeta>
        ) : (
          <>
            <Texto variante="nota">
              La IA lee el documento y te muestra el resumen, las partes, las fechas clave y los riesgos.
            </Texto>
            <Opcion
              icono="documento"
              titulo="Subir un archivo"
              detalle={
                puedeSubir
                  ? 'PDF, Word o foto, hasta 20 MB. Queda guardado en Docs para revisarlo y vincularlo a un caso.'
                  : 'Tu rol no puede subir documentos. Pide a un administrador que te dé permiso o pega el texto.'
              }
              deshabilitada={!puedeSubir}
              onPress={() => void subir.elegir()}
            />
            <Opcion
              icono="lapiz"
              titulo="Pegar o escribir el texto"
              detalle="Para un fragmento o un texto que ya tienes copiado. No se guarda."
              onPress={alPegar}
            />
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Opcion({
  icono,
  titulo,
  detalle,
  deshabilitada,
  onPress,
}: {
  icono: NombreIcono;
  titulo: string;
  detalle: string;
  deshabilitada?: boolean;
  onPress: () => void;
}) {
  return (
    <Presionable
      accessibilityRole="button"
      accessibilityLabel={titulo}
      accessibilityHint={detalle}
      disabled={deshabilitada}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        padding: 16,
        borderRadius: 20,
        borderCurve: 'continuous',
        borderWidth: 1,
        borderColor: colors.borde,
        backgroundColor: colors.superficie,
        opacity: deshabilitada ? 0.55 : 1,
      }}>
      <View
        style={{
          width: 48,
          height: 48,
          borderRadius: 14,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.tonos.violeta.fondo,
        }}>
        <Icono nombre={icono} tamano={22} color={colors.acento} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Texto variante="cuerpo" style={{ fontFamily: fontFamily.extrabold, fontSize: 16 }}>
          {titulo}
        </Texto>
        <Texto variante="nota">{detalle}</Texto>
      </View>
      <View style={{ transform: [{ rotate: '-90deg' }] }}>
        <Icono nombre="abajo" tamano={16} color={colors.textoSecundario} />
      </View>
    </Presionable>
  );
}

function Encabezado({ top, subtitulo, alVolver }: { top: number; subtitulo: string; alVolver?: () => void }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingTop: top + spacing.xs,
        paddingHorizontal: spacing.md,
        paddingBottom: spacing.sm,
      }}>
      <BotonVolver respaldo="/chat" onPress={alVolver} />
      <View style={{ flex: 1 }}>
        <Texto variante="cuerpo" accessibilityRole="header" style={{ fontFamily: fontFamily.extrabold, fontSize: 17 }}>
          Análisis de documento
        </Texto>
        <Texto variante="nota" numberOfLines={1}>
          {subtitulo}
        </Texto>
      </View>
    </View>
  );
}

function PegarTexto({ alVolver }: { alVolver: () => void }) {
  const { top, bottom } = useSafeAreaInsets();
  // El "atrás" del teléfono hace lo mismo que la flecha: vuelve a elegir.
  useEffect(() => {
    const escucha = BackHandler.addEventListener('hardwareBackPress', () => {
      alVolver();
      return true;
    });
    return () => escucha.remove();
  }, [alVolver]);
  const [datos, setDatos] = useState<DatosAnalisis>({ titulo: '', tipoDocumento: 'Contrato', contenido: '' });
  const [errores, setErrores] = useState<Record<string, string>>({});
  const analizar = useMutation({ mutationFn: analizarConIa, onError: (e) => avisarFallo(e) });
  const r = analizar.data;

  const enviar = () => {
    const valido = esquemaAnalisis.safeParse(datos);
    if (!valido.success) return setErrores(erroresDe(valido.error));
    setErrores({});
    analizar.mutate(valido.data);
  };
  const cambiar = <K extends keyof DatosAnalisis>(clave: K, valor: DatosAnalisis[K]) =>
    setDatos((d) => ({ ...d, [clave]: valor }));

  return (
    <KeyboardAvoidingView
      behavior="padding"
      style={{ flex: 1, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="dark" />
      {/* Volver regresa a elegir cómo analizar, no al chat. */}
      <Encabezado
        top={top}
        alVolver={alVolver}
        subtitulo={r ? datos.titulo.trim() || datos.tipoDocumento : 'Pega el texto y la IA lo revisa'}
      />

      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={{ gap: spacing.md, padding: spacing.md, paddingBottom: spacing.lg }}>
        {analizar.isPending ? (
          <Tarjeta>
            <Generando texto="Analizando…" />
          </Tarjeta>
        ) : r ? (
          <Resultado r={r} />
        ) : (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {TIPOS_DOCUMENTO.map((t) => (
                <ChipFiltro key={t} texto={t} elegido={datos.tipoDocumento === t} onPress={() => cambiar('tipoDocumento', t)} />
              ))}
            </View>
            <CampoTexto
              etiqueta="Título (opcional)"
              placeholder="Ej.: Contrato de arrendamiento"
              value={datos.titulo}
              onChangeText={(t) => cambiar('titulo', t)}
              maxLength={MAXIMOS_IA.titulo}
              error={errores.titulo}
            />
            <CampoTexto
              etiqueta="Texto del documento"
              placeholder="Pega aquí el texto completo"
              multiline
              value={datos.contenido}
              onChangeText={(t) => cambiar('contenido', t)}
              maxLength={MAXIMOS_IA.documento}
              error={errores.contenido}
            />
            <Texto variante="nota" style={{ textAlign: 'right', fontVariant: ['tabular-nums'] }}>
              {datos.contenido.length.toLocaleString('es-EC')} / {MAXIMOS_IA.documento.toLocaleString('es-EC')}
            </Texto>
          </>
        )}
      </ScrollView>

      <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: bottom + spacing.sm }}>
        {r && !analizar.isPending ? (
          <Boton titulo="Analizar otro" variante="blanco" icono="documento" iconoAlInicio onPress={() => analizar.reset()} />
        ) : (
          <Boton
            titulo="Analizar con IA"
            variante="morado"
            icono="chispa"
            iconoAlInicio
            cargando={analizar.isPending}
            onPress={enviar}
          />
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

function Tarjeta({ titulo, children }: { titulo?: string; children: ReactNode }) {
  return (
    <View style={{ gap: 10, padding: 16, borderRadius: 20, borderCurve: 'continuous', backgroundColor: colors.superficie }}>
      {titulo && (
        <Texto variante="seccion" accessibilityRole="header">
          {titulo}
        </Texto>
      )}
      {children}
    </View>
  );
}

function Resultado({ r }: { r: RespuestaAnalisis }) {
  return (
    <>
      <Tarjeta titulo="Resumen">
        <Texto variante="cuerpo" selectable style={{ fontSize: 14, lineHeight: 21 }}>
          {r.resumen}
        </Texto>
      </Tarjeta>

      {r.partes.length > 0 && (
        <Tarjeta titulo="Partes">
          {r.partes.map((p) => (
            <View key={`${p.nombre}-${p.rol}`} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              <Texto variante="cuerpo" selectable style={{ flex: 1, fontFamily: fontFamily.bold, fontSize: 14 }}>
                {p.nombre}
              </Texto>
              <Texto variante="nota">{p.rol}</Texto>
            </View>
          ))}
        </Tarjeta>
      )}

      {r.fechasClave.length > 0 && (
        <Tarjeta titulo="Fechas clave">
          {r.fechasClave.map((f) => (
            <View key={`${f.fecha}-${f.descripcion}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Texto
                  variante="cuerpo"
                  selectable
                  style={{ fontFamily: fontFamily.bold, fontSize: 14, fontVariant: ['tabular-nums'] }}>
                  {f.fecha}
                </Texto>
                <Texto variante="nota">{f.descripcion}</Texto>
              </View>
              {fechaAgendable(f.fecha) && (
                <Presionable
                  accessibilityLabel={`Agendar ${f.descripcion} el ${f.fecha}`}
                  onPress={() =>
                    router.push({
                      pathname: '/actividad/nueva',
                      params: { fecha: `${f.fecha.slice(0, 10)}T09:00:00`, titulo: f.descripcion },
                    })
                  }
                  style={{
                    height: 34,
                    paddingHorizontal: 12,
                    justifyContent: 'center',
                    borderRadius: 17,
                    borderWidth: 1.5,
                    borderColor: colors.borde,
                  }}>
                  <Texto variante="chip">Agendar</Texto>
                </Presionable>
              )}
            </View>
          ))}
        </Tarjeta>
      )}

      {r.riesgos.length > 0 && (
        <Tarjeta titulo="Riesgos">
          {r.riesgos.map((x) => {
            const tono = TONO_RIESGO[x.nivel];
            return (
              <View key={x.descripcion} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
                <Texto
                  variante="nota"
                  accessibilityLabel={`Riesgo ${tono.titulo.toLowerCase()}`}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 2,
                    borderRadius: 999,
                    overflow: 'hidden',
                    fontSize: 11,
                    fontFamily: fontFamily.bold,
                    backgroundColor: tono.fondo,
                    color: tono.texto,
                  }}>
                  {tono.titulo}
                </Texto>
                <Texto variante="cuerpo" selectable style={{ flex: 1, fontSize: 14 }}>
                  {x.descripcion}
                </Texto>
              </View>
            );
          })}
        </Tarjeta>
      )}

      {r.recomendaciones.length > 0 && (
        <Tarjeta titulo="Recomendaciones">
          {r.recomendaciones.map((x) => (
            <View key={x} style={{ flexDirection: 'row', gap: 8 }}>
              <Texto variante="nota">•</Texto>
              <Texto variante="cuerpo" selectable style={{ flex: 1, fontSize: 14 }}>
                {x}
              </Texto>
            </View>
          ))}
        </Tarjeta>
      )}

      <AvisoRevision texto={r.advertenciaLegal} />
    </>
  );
}
