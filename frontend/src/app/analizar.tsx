import { t } from '@lingui/core/macro';
import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Boton } from '@/components/boton';
import { BotonVolver } from '@/components/boton-volver';
import { CampoTexto } from '@/components/campo-texto';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { ChipFiltro } from '@/features/administracion/piezas';
import { avisarFallo } from '@/features/administracion/use-acciones';
import { analizarConIa } from '@/features/asistente/api';
import { MAXIMOS_IA, type RespuestaAnalisis } from '@/features/asistente/contrato';
import {
  erroresDe,
  esquemaAnalisis,
  fechaAgendable,
  TIPOS_DOCUMENTO,
  TITULO_TIPO_DOCUMENTO,
  type DatosAnalisis,
} from '@/features/asistente/esquemas';
import { AvisoRevision, Generando, TONO_RIESGO } from '@/features/asistente/piezas';
import { colors, fontFamily, gradients, spacing } from '@/theme';

// "Análisis de documento" con /ia/analizar-documento (docs/api/ia.md). Hoy se
// pega el texto: pasar un PDF o una foto a texto llega después (con el
// backend de documentos). Resultado: resumen, partes, fechas clave (que se
// pueden agendar), riesgos por nivel y recomendaciones. No se guarda en el
// historial: traería el texto completo del documento al teléfono.
export default function Analizar() {
  const { top, bottom } = useSafeAreaInsets();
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
            {t`Análisis de documento`}
          </Texto>
          <Texto variante="nota" numberOfLines={1}>
            {r ? datos.titulo.trim() || datos.tipoDocumento : t`Pega el texto y la IA lo revisa`}
          </Texto>
        </View>
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={{ gap: spacing.md, padding: spacing.md, paddingBottom: spacing.lg }}>
        {analizar.isPending ? (
          <Tarjeta>
            <Generando texto={t`Analizando…`} />
          </Tarjeta>
        ) : r ? (
          <Resultado r={r} />
        ) : (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {TIPOS_DOCUMENTO.map((tipo) => (
                <ChipFiltro
                  key={tipo}
                  texto={TITULO_TIPO_DOCUMENTO[tipo]}
                  elegido={datos.tipoDocumento === tipo}
                  onPress={() => cambiar('tipoDocumento', tipo)}
                />
              ))}
            </View>
            <CampoTexto
              etiqueta={t`Título (opcional)`}
              placeholder={t`Ej.: Contrato de arrendamiento`}
              value={datos.titulo}
              onChangeText={(t) => cambiar('titulo', t)}
              maxLength={MAXIMOS_IA.titulo}
              error={errores.titulo}
            />
            <CampoTexto
              etiqueta={t`Texto del documento`}
              placeholder={t`Pega aquí el texto completo`}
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
          <Boton titulo={t`Analizar otro`} variante="blanco" icono="documento" iconoAlInicio onPress={() => analizar.reset()} />
        ) : (
          <Boton
            titulo={t`Analizar con IA`}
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
      <Tarjeta titulo={t`Resumen`}>
        <Texto variante="cuerpo" selectable style={{ fontSize: 14, lineHeight: 21 }}>
          {r.resumen}
        </Texto>
      </Tarjeta>

      {r.partes.length > 0 && (
        <Tarjeta titulo={t`Partes`}>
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
        <Tarjeta titulo={t`Fechas clave`}>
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
                  accessibilityLabel={t`Agendar ${f.descripcion} el ${f.fecha}`}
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
                  <Texto variante="chip">{t`Agendar`}</Texto>
                </Presionable>
              )}
            </View>
          ))}
        </Tarjeta>
      )}

      {r.riesgos.length > 0 && (
        <Tarjeta titulo={t`Riesgos`}>
          {r.riesgos.map((x) => {
            const tono = TONO_RIESGO[x.nivel];
            return (
              <View key={x.descripcion} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
                <Texto
                  variante="nota"
                  accessibilityLabel={t`Riesgo ${tono.titulo.toLowerCase()}`}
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
        <Tarjeta titulo={t`Recomendaciones`}>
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
