import { t } from '@lingui/core/macro';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, Share, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Boton } from '@/components/boton';
import { BotonVolver } from '@/components/boton-volver';
import { CampoTexto } from '@/components/campo-texto';
import { Icono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { TituloDestacado } from '@/components/titulo-destacado';
import { ChipFiltro } from '@/features/administracion/piezas';
import { avisarFallo } from '@/features/administracion/use-acciones';
import { redactarConIa } from '@/features/asistente/api';
import { MAXIMOS_IA, type Conversacion, type PedidoRedaccion, type Redaccion } from '@/features/asistente/contrato';
import {
  erroresDe,
  esquemaRedaccion,
  partesDelCaso,
  PLANTILLAS_ESCRITO,
  TITULO_PLANTILLA,
  type DatosRedaccion,
} from '@/features/asistente/esquemas';
import { idLocal, useConversaciones, useCuentaAsistente, useHistorialAsistente } from '@/features/asistente/historial-local';
import { AvisoRevision, Generando, TextoConMarcadores } from '@/features/asistente/piezas';
import { CLAVES_CASOS, consultarCaso } from '@/features/casos/api';
import { enviarARevision } from '@/features/revision/api';
import { avisar } from '@/services/avisos';
import { colors, fontFamily, gradients, spacing, type, vivo } from '@/theme';

/** Ajustes rápidos del diseño: vuelven a pedir el borrador con una indicación más. */
const AJUSTES = [
  { get titulo() { return t`Más formal`; }, icono: 'lapiz', get pedido() { return t`Usa un tono más formal.`; } },
  {
    get titulo() { return t`Resumir`; },
    icono: 'lista',
    get pedido() { return t`Hazlo más breve, sin perder lo esencial.`; },
  },
] as const;

const VACIO: DatosRedaccion = { tipoEscrito: '', jurisdiccion: 'Ecuador', instrucciones: '', partes: [] };

// "Redactar escrito" (diseño RedactarIA), con /ia/redactar (docs/api/ia.md).
// Primero se pide qué escrito y con qué datos; la IA devuelve un borrador con
// [MARCADORES] donde le faltó un dato (resaltados) y notas de revisión. El
// borrador se puede editar y queda en el historial de este teléfono.
// Con ?casoId= trae los datos del caso; con ?id= retoma un borrador guardado.
export default function Redactar() {
  const { id, casoId } = useLocalSearchParams<{ id?: string; casoId?: string }>();
  const guardadas = useConversaciones();
  const [previa] = useState(() => guardadas.find((c) => c.id === id && c.redaccion));
  return <Formulario previa={previa} casoId={previa?.caso?.id ?? casoId} />;
}

function Formulario({ previa, casoId }: { previa?: Conversacion; casoId?: string }) {
  const { top, bottom } = useSafeAreaInsets();
  const cuenta = useCuentaAsistente();
  const guardar = useHistorialAsistente((s) => s.guardar);
  const conversacionId = useRef(previa?.id ?? idLocal('red'));
  const [datos, setDatos] = useState<DatosRedaccion>(() => (previa?.redaccion ? aDatos(previa.redaccion.pedido) : VACIO));
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [resultado, setResultado] = useState<Redaccion | null>(previa?.redaccion ?? null);
  const [editando, setEditando] = useState(false);
  // "Otro": el tipo de escrito no es una de las plantillas (se escribe a mano).
  const [otro, setOtro] = useState(
    () => !!datos.tipoEscrito && !(PLANTILLAS_ESCRITO as readonly string[]).includes(datos.tipoEscrito),
  );
  // "Más datos" se abre solo si ya hay partes (vienen del caso) o un error
  // adentro, para que no quede escondido; si no, la persona decide.
  const [masDatos, setMasDatos] = useState<boolean | null>(null);
  const verMas = masDatos ?? (datos.partes.length > 0 || !!errores.jurisdiccion || !!errores.partes);

  const caso = useQuery({
    queryKey: CLAVES_CASOS.uno(casoId ?? ''),
    queryFn: () => consultarCaso(casoId!),
    enabled: !!casoId,
    meta: { accesoPropio: true },
  });
  // Una sola vez: los datos del caso llenan las partes si aún están vacías.
  const prellenado = useRef(!!previa);
  useEffect(() => {
    if (!caso.data || prellenado.current) return;
    prellenado.current = true;
    const partes = partesDelCaso(caso.data);
    setDatos((d) => (d.partes.length ? d : { ...d, partes }));
  }, [caso.data]);

  const refCaso = caso.data ? { id: caso.data.id, numero: caso.data.numero, titulo: caso.data.titulo } : (previa?.caso ?? null);

  const recordar = (r: Redaccion) => {
    setResultado(r);
    if (!cuenta) return;
    guardar(cuenta, {
      id: conversacionId.current,
      titulo: r.pedido.tipoEscrito,
      tipo: 'redaccion',
      caso: refCaso,
      documento: null,
      actualizadaEn: new Date().toISOString(),
      mensajes: [],
      redaccion: r,
    });
  };

  const generar = useMutation({
    mutationFn: (pedido: PedidoRedaccion) => redactarConIa(pedido).then((r) => ({ pedido, r })),
    onSuccess: ({ pedido, r }) =>
      recordar({ pedido, borrador: r.borrador, notasRevision: r.notasRevision, advertencia: r.advertenciaLegal }),
    onError: (error) => avisarFallo(error),
  });

  // Enviar a la bandeja de revisión ("Validación de la IA"): un abogado con
  // "aprobar_ia" lo aprueba, corrige o rechaza. Se recuerda qué texto se envió:
  // si después se edita el borrador, se puede volver a enviar.
  const [enviado, setEnviado] = useState<string | null>(null);
  const aRevision = useMutation({
    mutationFn: (r: Redaccion) =>
      enviarARevision({
        tipoEscrito: r.pedido.tipoEscrito,
        texto: r.borrador,
        notasRevision: r.notasRevision,
        ...(refCaso && { casoId: refCaso.id }),
      }),
    onSuccess: (_rev, r) => {
      setEnviado(r.borrador);
      avisar(t`Enviado a revisión. Un abogado lo aprobará en "Validación de la IA".`, 'exito');
    },
    onError: (error) => avisarFallo(error),
  });

  const enviar = (extra?: string) => {
    const valido = esquemaRedaccion.safeParse(datos);
    if (!valido.success) {
      setErrores(erroresDe(valido.error));
      return;
    }
    setErrores({});
    setEditando(false);
    const pedido = valido.data;
    // El ajuste va al final de las instrucciones, sin pasarse del tope.
    const instrucciones = extra ? `${pedido.instrucciones}\n\n${extra}`.slice(0, MAXIMOS_IA.instrucciones) : pedido.instrucciones;
    generar.mutate({ ...pedido, instrucciones });
  };

  const cambiar = <K extends keyof DatosRedaccion>(clave: K, valor: DatosRedaccion[K]) =>
    setDatos((d) => ({ ...d, [clave]: valor }));
  const cambiarParte = (i: number, campo: 'clave' | 'valor', valor: string) =>
    cambiar(
      'partes',
      datos.partes.map((p, j) => (j === i ? { ...p, [campo]: valor } : p)),
    );

  const subtitulo = refCaso ? t`Proceso ${refCaso.numero}` : casoId ? t`Cargando el caso…` : t`Sin caso`;
  const conBorrador = resultado && !generar.isPending;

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
        <BotonVolver respaldo="/chat" />
        <View style={{ flex: 1 }}>
          <Texto variante="cuerpo" accessibilityRole="header" style={{ fontFamily: fontFamily.extrabold, fontSize: 17 }}>
            {t`Redactar escrito`}
          </Texto>
          <Texto variante="nota" numberOfLines={1}>
            {subtitulo}
          </Texto>
        </View>
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={{ gap: spacing.md, padding: spacing.md, paddingBottom: spacing.lg }}>
        {resultado || generar.isPending ? (
          <>
            <Presionable
              accessibilityLabel={t`Plantilla: ${datos.tipoEscrito}. Cambiar los datos`}
              onPress={() => setResultado(null)}
              disabled={generar.isPending}
              style={{
                alignSelf: 'flex-start',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                height: 40,
                paddingHorizontal: 12,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: colors.borde,
                backgroundColor: colors.superficie,
              }}>
              <Icono nombre="cuadricula" tamano={16} color={colors.acento} />
              <Texto variante="cuerpo" numberOfLines={1} style={{ fontSize: 13, flexShrink: 1 }}>
                {t`Plantilla:`}{' '}<Texto style={{ fontFamily: fontFamily.extrabold, fontSize: 13 }}>{datos.tipoEscrito}</Texto>
              </Texto>
              <Icono nombre="abajo" tamano={14} color={colors.textoSecundario} />
            </Presionable>

            <View
              style={{
                gap: 10,
                padding: 20,
                borderRadius: 20,
                borderCurve: 'continuous',
                backgroundColor: colors.superficie,
                boxShadow: '0 18px 40px -22px rgba(60,40,140,.55)',
              }}>
              {generar.isPending ? (
                <Generando />
              ) : editando ? (
                <TextInput
                  accessibilityLabel={t`Borrador`}
                  multiline
                  autoFocus
                  value={resultado!.borrador}
                  onChangeText={(borrador) => setResultado({ ...resultado!, borrador })}
                  style={[type.cuerpo, { fontSize: 14, lineHeight: 22, padding: 0, minHeight: 240 }]}
                />
              ) : (
                <TextoConMarcadores texto={resultado!.borrador} />
              )}
            </View>

            {conBorrador && (
              <>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  <Herramienta
                    titulo={editando ? t`Listo` : t`Editar`}
                    icono={editando ? 'check' : 'lapiz'}
                    onPress={() => {
                      // Al terminar de editar, el texto corregido queda en el historial.
                      if (editando) recordar(resultado);
                      setEditando(!editando);
                    }}
                  />
                  {!editando &&
                    AJUSTES.map((a) => (
                      <Herramienta key={a.titulo} titulo={a.titulo} icono={a.icono} onPress={() => enviar(a.pedido)} />
                    ))}
                </View>

                {resultado.notasRevision.length > 0 && (
                  <View style={{ gap: 6 }}>
                    <Texto variante="seccion" accessibilityRole="header">
                      {t`Para revisar`}
                    </Texto>
                    {resultado.notasRevision.map((n) => (
                      <View key={n} style={{ flexDirection: 'row', gap: 8 }}>
                        <Texto variante="nota">•</Texto>
                        <Texto variante="cuerpo" selectable style={{ flex: 1, fontSize: 14 }}>
                          {n}
                        </Texto>
                      </View>
                    ))}
                  </View>
                )}
                <AvisoRevision texto={t`Borrador generado por IA — requiere revisión. ${resultado.advertencia}`} />
              </>
            )}
          </>
        ) : (
          <>
            <View style={{ gap: 6 }}>
              <TituloDestacado texto={t`¿Qué escrito`} destacado={t`necesitas?`} variante="tituloPaso" />
              <Texto variante="nota">
                {t`Elige el escrito y cuéntame el caso. Te armo un borrador para que lo revises; lo que me falte lo dejo marcado [ASÍ] para que lo completes.`}
              </Texto>
            </View>

            <View style={{ gap: 10 }}>
              <Paso numero={1} titulo={t`Elige el escrito`} />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {PLANTILLAS_ESCRITO.map((p) => (
                  <ChipFiltro
                    key={p}
                    texto={TITULO_PLANTILLA[p]}
                    elegido={!otro && datos.tipoEscrito === p}
                    onPress={() => {
                      setOtro(false);
                      cambiar('tipoEscrito', p);
                    }}
                  />
                ))}
                <ChipFiltro
                  texto={t`Otro`}
                  elegido={otro}
                  onPress={() => {
                    setOtro(true);
                    cambiar('tipoEscrito', '');
                  }}
                />
              </View>
              {otro ? (
                <CampoTexto
                  etiqueta={t`¿Cuál?`}
                  placeholder={t`Ej.: Solicitud de medidas cautelares`}
                  autoFocus
                  value={datos.tipoEscrito}
                  onChangeText={(t) => cambiar('tipoEscrito', t)}
                  maxLength={MAXIMOS_IA.tipo}
                  error={errores.tipoEscrito}
                />
              ) : (
                errores.tipoEscrito && (
                  <Texto variante="nota" style={{ color: colors.error }} accessibilityLiveRegion="polite">
                    {errores.tipoEscrito}
                  </Texto>
                )
              )}
            </View>

            <View style={{ gap: 10 }}>
              <Paso numero={2} titulo={t`Cuéntame el caso`} />
              <CampoTexto
                etiqueta={t`Qué necesitas`}
                placeholder={t`Ej.: Pensión para un niño de 5 años. El padre gana 900 USD al mes y no paga desde enero.`}
                multiline
                value={datos.instrucciones}
                onChangeText={(t) => cambiar('instrucciones', t)}
                maxLength={MAXIMOS_IA.instrucciones}
                error={errores.instrucciones}
              />
            </View>

            <View
              style={{
                borderRadius: 18,
                borderCurve: 'continuous',
                borderWidth: 1,
                borderColor: colors.borde,
                backgroundColor: colors.superficie,
              }}>
              <Presionable
                accessibilityRole="button"
                accessibilityLabel={t`Más datos (opcional)`}
                accessibilityState={{ expanded: verMas }}
                onPress={() => setMasDatos(!verMas)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold, fontSize: 14 }}>
                    {t`Más datos (opcional)`}
                  </Texto>
                  <Texto variante="nota" numberOfLines={1}>
                    {resumenMasDatos(datos)}
                  </Texto>
                </View>
                <View style={{ transform: [{ rotate: verMas ? '180deg' : '0deg' }] }}>
                  <Icono nombre="abajo" tamano={16} color={colors.textoSecundario} />
                </View>
              </Presionable>

              {verMas && (
                <View style={{ gap: spacing.md, paddingHorizontal: 14, paddingBottom: 14 }}>
                  <CampoTexto
                    etiqueta={t`Jurisdicción`}
                    value={datos.jurisdiccion}
                    onChangeText={(t) => cambiar('jurisdiccion', t)}
                    maxLength={MAXIMOS_IA.tipo}
                    error={errores.jurisdiccion}
                  />
                  <View style={{ gap: 8 }}>
                    <Texto variante="etiqueta">{t`Datos de las partes`}</Texto>
                    <Texto variante="nota">{t`Por ejemplo: actora → María López, juzgado → Unidad Judicial de Quito.`}</Texto>
                  {datos.partes.map((p, i) => (
                    <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <TextInput
                        accessibilityLabel={t`Dato ${i + 1}`}
                        placeholder={t`Dato (ej.: actora)`}
                        placeholderTextColor={colors.textoSecundario}
                        value={p.clave}
                        maxLength={MAXIMOS_IA.claveParte}
                        onChangeText={(t) => cambiarParte(i, 'clave', t)}
                        style={[type.cuerpo, estiloFila, { flex: 1 }]}
                      />
                      <TextInput
                        accessibilityLabel={t`Valor del dato ${i + 1}`}
                        placeholder={t`Valor`}
                        placeholderTextColor={colors.textoSecundario}
                        value={p.valor}
                        maxLength={MAXIMOS_IA.valorParte}
                        onChangeText={(t) => cambiarParte(i, 'valor', t)}
                        style={[type.cuerpo, estiloFila, { flex: 1.4 }]}
                      />
                      <Presionable
                        accessibilityLabel={t`Quitar el dato ${i + 1}`}
                        hitSlop={8}
                        onPress={() =>
                          cambiar(
                            'partes',
                            datos.partes.filter((_, j) => j !== i),
                          )
                        }>
                        <Icono nombre="cerrar" tamano={16} color={colors.textoSecundario} />
                      </Presionable>
                    </View>
                  ))}
                  {datos.partes.length < MAXIMOS_IA.datosPartes && (
                    <Boton
                      titulo={t`Agregar dato`}
                      variante="texto"
                      icono="mas"
                      iconoAlInicio
                      onPress={() => cambiar('partes', [...datos.partes, { clave: '', valor: '' }])}
                      style={{ alignSelf: 'flex-start' }}
                    />
                  )}
                  {errores.partes && (
                    <Texto variante="nota" style={{ color: colors.error }}>
                      {errores.partes}
                    </Texto>
                  )}
                  </View>
                </View>
              )}
            </View>
          </>
        )}
      </ScrollView>

      <View
        style={{
          flexDirection: 'row',
          gap: 8,
          paddingHorizontal: spacing.md,
          paddingTop: spacing.sm,
          paddingBottom: bottom + spacing.sm,
        }}>
        {conBorrador ? (
          <>
            <Boton
              titulo={t`Exportar`}
              variante="blanco"
              icono="descargar"
              iconoAlInicio
              onPress={() => void Share.share({ title: resultado.pedido.tipoEscrito, message: resultado.borrador })}
              style={{ flex: 1 }}
            />
            <Boton
              titulo={enviado === resultado.borrador ? t`Enviado a revisión` : t`Enviar a revisión`}
              icono="check"
              iconoAlInicio
              cargando={aRevision.isPending}
              deshabilitado={enviado === resultado.borrador}
              onPress={() => aRevision.mutate(resultado)}
              style={{ flex: 1.5 }}
            />
          </>
        ) : (
          <Boton
            titulo={t`Generar borrador`}
            variante="morado"
            icono="chispa"
            iconoAlInicio
            cargando={generar.isPending}
            onPress={() => enviar()}
            style={{ flex: 1 }}
          />
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

// Va junto a `type.cuerpo` en el style (copiarlo aquí dejaría su color fijo).
const estiloFila = vivo({
  height: 48,
  paddingHorizontal: 12,
  borderRadius: 14,
  borderWidth: 1.5,
  get borderColor() { return colors.borde; },
  get backgroundColor() { return colors.superficie; },
});

/** Lo que hay dentro de "Más datos", para verlo sin abrirlo. */
function resumenMasDatos({ jurisdiccion, partes }: DatosRedaccion) {
  const cuantos = partes.filter((p) => p.clave.trim() && p.valor.trim()).length;
  const lugar = jurisdiccion.trim() || t`sin jurisdicción`;
  if (!cuantos) return t`${lugar} · sin datos de las partes`;
  return cuantos === 1 ? t`${lugar} · 1 dato de las partes` : t`${lugar} · ${cuantos} datos de las partes`;
}

/** Número del paso en un círculo y su título ("1 Elige el escrito"). */
function Paso({ numero, titulo }: { numero: number; titulo: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.acentoFondo,
        }}>
        <Texto variante="nota" style={{ color: colors.sobreOscuro, fontFamily: fontFamily.extrabold }}>
          {numero}
        </Texto>
      </View>
      <Texto variante="seccion" accessibilityRole="header">
        {titulo}
      </Texto>
    </View>
  );
}

function aDatos(p: PedidoRedaccion): DatosRedaccion {
  return {
    tipoEscrito: p.tipoEscrito,
    jurisdiccion: p.jurisdiccion ?? '',
    instrucciones: p.instrucciones,
    partes: Object.entries(p.datosPartes ?? {}).map(([clave, valor]) => ({ clave, valor })),
  };
}

function Herramienta({ titulo, icono, onPress }: { titulo: string; icono: 'lapiz' | 'lista' | 'check'; onPress: () => void }) {
  return (
    <Presionable
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        height: 44,
        paddingHorizontal: 14,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: colors.borde,
        backgroundColor: colors.superficie,
      }}>
      <Icono nombre={icono} tamano={16} color={colors.acento} />
      <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold, fontSize: 13 }}>
        {titulo}
      </Texto>
    </Presionable>
  );
}
