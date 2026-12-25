import { t } from '@lingui/core/macro';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AvisoError } from '@/components/aviso-error';
import { Boton } from '@/components/boton';
import { CampoTexto } from '@/components/campo-texto';
import { Chip } from '@/components/chip';
import { HojaOpciones } from '@/components/hoja-opciones';
import { Icono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { SelectorFechaHora } from '@/components/selector-fecha-hora';
import { SelectorPestanas } from '@/components/selector-pestanas';
import { Texto } from '@/components/texto';
import { EncabezadoAdmin } from '@/features/administracion/piezas';
import { CLAVES_CASOS, consultarCasos, consultarResponsables } from '@/features/casos/api';
import { aplicarErrorApi } from '@/services/api/errores-formulario';
import { avisar } from '@/services/avisos';
import { useSesion } from '@/services/sesion';
import { colors, gradients, MARGEN_PANTALLA, spacing } from '@/theme';

import { CLAVES_AGENDA, crearActividad, editarActividad } from './api';
import { RECORDATORIOS, TIPOS_ACTIVIDAD, type Actividad, type CambioActividad } from './contrato';
import { esquemaActividad, type DatosActividad } from './esquemas';

import { SelectorResponsable } from '@/features/casos/selector-responsable';
const volver = () => (router.canGoBack() ? router.back() : router.replace('/agenda'));
const CAMPOS = ['tipo', 'titulo', 'fecha', 'lugar', 'casoId', 'responsableId', 'recordatorios', 'notas'] as const;

/** A las 9:00 del día elegido en la agenda; si no hay, la próxima hora en punto. */
function fechaInicial(fecha?: string) {
  if (fecha) {
    const d = new Date(fecha);
    d.setHours(9, 0, 0, 0);
    return d;
  }
  const d = new Date();
  d.setHours(d.getHours() + 1, 0, 0, 0);
  return d;
}

type Props = {
  actual?: Actividad;
  fecha?: string;
  casoInicial?: string;
  /** Para agendar algo que ya tiene nombre (una fecha clave del análisis con IA). */
  tituloInicial?: string;
};

// "Nueva actividad" / "Editar actividad" (diseño ActividadForm).
export function FormularioActividad({ actual, fecha, casoInicial, tituloInicial }: Props) {
  const { top, bottom } = useSafeAreaInsets();
  const cliente = useQueryClient();
  const yo = useSesion((s) => s.usuario?.id);
  const [errorGeneral, setErrorGeneral] = useState<string>();
  const [eligiendoCaso, setEligiendoCaso] = useState(false);
  const casos = useQuery({ queryKey: CLAVES_CASOS.lista, queryFn: consultarCasos, meta: { accesoPropio: true } });
  const responsables = useQuery({
    queryKey: CLAVES_CASOS.responsables,
    queryFn: consultarResponsables,
    meta: { accesoPropio: true },
  });

  const {
    control,
    handleSubmit,
    setValue,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<DatosActividad, unknown, CambioActividad>({
    resolver: zodResolver(esquemaActividad),
    defaultValues: {
      tipo: actual?.tipo ?? 'tarea',
      titulo: actual?.titulo ?? tituloInicial?.slice(0, 120) ?? '',
      fecha: actual ? new Date(actual.fecha) : fechaInicial(fecha),
      lugar: actual?.lugar ?? '',
      casoId: actual ? (actual.caso?.id ?? null) : (casoInicial ?? null),
      responsableId: actual?.responsable.id ?? yo ?? '',
      recordatorios: actual?.recordatorios ?? ['1d'],
      notas: actual?.notas ?? '',
    },
  });
  const [casoId, responsableId] = useWatch({ control, name: ['casoId', 'responsableId'] });
  const caso = casoId ? (casos.data?.find((c) => c.id === casoId) ?? actual?.caso) : null;

  const guardar = handleSubmit(async (cambio) => {
    setErrorGeneral(undefined);
    try {
      const actividad = actual ? await editarActividad(actual.id, cambio) : await crearActividad(cambio);
      cliente.setQueryData(CLAVES_AGENDA.una(actividad.id), actividad);
      void cliente.invalidateQueries({ queryKey: CLAVES_AGENDA.lista });
      void cliente.invalidateQueries({ queryKey: ['casos'] });
      avisar(actual ? t`Actividad guardada` : t`Actividad creada`, 'exito');
      if (actual) volver();
      else router.replace({ pathname: '/actividad/[id]', params: { id: actividad.id } });
    } catch (error) {
      setErrorGeneral(aplicarErrorApi(error, setError, CAMPOS));
    }
  });

  return (
    <View style={{ flex: 1, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ flexGrow: 1, paddingTop: top + spacing.xs, paddingBottom: bottom + spacing.xl }}>
        <EncabezadoAdmin texto={actual ? t`Editar` : t`Nueva`} destacado={t`actividad`} respaldo="/agenda" />

        <View style={{ gap: spacing.md, paddingHorizontal: MARGEN_PANTALLA, paddingTop: spacing.sm }}>
          <Controller
            control={control}
            name="tipo"
            render={({ field: { onChange, value } }) => (
              <SelectorPestanas
                tipo="opciones"
                accessibilityLabel={t`Tipo de actividad`}
                opciones={TIPOS_ACTIVIDAD}
                valor={value}
                onCambiar={onChange}
              />
            )}
          />
          <Controller
            control={control}
            name="titulo"
            render={({ field: { onChange, onBlur, value } }) => (
              <CampoTexto
                etiqueta={t`Título`}
                placeholder={t`Ej. Audiencia preliminar`}
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.titulo?.message}
              />
            )}
          />

          <View style={{ gap: 8 }}>
            <Texto variante="etiqueta">{t`Caso vinculado`}</Texto>
            <Presionable
              accessibilityLabel={caso ? t`Caso: Proceso ${caso.numero}. Cambiar` : t`Elegir caso`}
              onPress={() => setEligiendoCaso(true)}
              style={{
                height: 54,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                paddingHorizontal: 16,
                borderRadius: 16,
                borderWidth: 1.5,
                borderColor: errors.casoId ? colors.error : colors.borde,
                backgroundColor: colors.superficie,
              }}>
              <Icono nombre="carpeta" tamano={18} color={colors.textoSecundario} />
              <Texto variante="cuerpo" numberOfLines={1} style={{ flex: 1, color: caso ? colors.texto : colors.textoSecundario }}>
                {caso ? t`Proceso ${caso.numero} · ${caso.titulo}` : t`Sin caso`}
              </Texto>
              <Icono nombre="abajo" tamano={16} color={colors.textoSecundario} />
            </Presionable>
          </View>

          <Controller
            control={control}
            name="fecha"
            render={({ field: { onChange, value } }) => (
              <SelectorFechaHora valor={value} onCambiar={onChange} error={errors.fecha?.message} />
            )}
          />
          <Controller
            control={control}
            name="lugar"
            render={({ field: { onChange, onBlur, value } }) => (
              <CampoTexto
                etiqueta={t`Lugar (opcional)`}
                placeholder={t`Juzgado, oficina o enlace`}
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.lugar?.message}
              />
            )}
          />

          <View style={{ gap: 8 }}>
            <Texto variante="etiqueta">{t`Responsable`}</Texto>
            <SelectorResponsable
              personas={responsables.data ?? []}
              valor={responsableId}
              onCambiar={(id) => setValue('responsableId', id, { shouldDirty: true, shouldValidate: true })}
            />
            {errors.responsableId && (
              <Texto variante="nota" style={{ color: colors.error }}>
                {errors.responsableId.message}
              </Texto>
            )}
          </View>

          <View style={{ gap: 8 }}>
            <Texto variante="etiqueta">{t`Recordatorio`}</Texto>
            <Controller
              control={control}
              name="recordatorios"
              render={({ field: { onChange, value } }) => (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {RECORDATORIOS.map(({ valor, titulo }) => {
                    const elegido = value.includes(valor);
                    return (
                      <Chip
                        key={valor}
                        texto={t`${titulo} antes`}
                        seleccionado={elegido}
                        onPress={() => onChange(elegido ? value.filter((r) => r !== valor) : [...value, valor])}
                      />
                    );
                  })}
                </View>
              )}
            />
          </View>

          <Controller
            control={control}
            name="notas"
            render={({ field: { onChange, onBlur, value } }) => (
              <CampoTexto
                etiqueta={t`Notas (opcional)`}
                multiline
                textAlignVertical="top"
                maxLength={1000}
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.notas?.message}
              />
            )}
          />
        </View>

        <View style={{ flex: 1, minHeight: spacing.xl }} />
        <View style={{ gap: 10, paddingHorizontal: MARGEN_PANTALLA }}>
          <AvisoError mensaje={errorGeneral} />
          <Boton
            titulo={actual ? t`Guardar cambios` : t`Guardar`}
            deshabilitado={!!actual && !isDirty}
            cargando={isSubmitting}
            onPress={() => void guardar()}
          />
        </View>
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
              setValue('casoId', c.id, { shouldDirty: true });
              setEligiendoCaso(false);
            },
          })),
          {
            titulo: t`Sin caso`,
            elegida: casoId === null,
            onPress: () => {
              setValue('casoId', null, { shouldDirty: true });
              setEligiendoCaso(false);
            },
          },
        ]}
      />
    </View>
  );
}
