import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AvisoError } from '@/components/aviso-error';
import { Boton } from '@/components/boton';
import { CampoTexto } from '@/components/campo-texto';
import { Chip } from '@/components/chip';
import { EtiquetaPronto } from '@/components/filas';
import { HojaOpciones } from '@/components/hoja-opciones';
import { Icono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { SelectorPestanas } from '@/components/selector-pestanas';
import { Texto } from '@/components/texto';
import { useMovimientoReducido } from '@/components/use-movimiento-reducido';
import { EncabezadoAdmin } from '@/features/administracion/piezas';
import { CLAVES_CLIENTES, consultarClientes } from '@/features/clientes/api';
import { MATERIAS } from '@/features/onboarding/esquemas';
import { aplicarErrorApi } from '@/services/api/errores-formulario';
import { avisar } from '@/services/avisos';
import { useSesion } from '@/services/sesion';
import { colors, fontFamily, gradients, MARGEN_PANTALLA, motion, spacing } from '@/theme';

import { CLAVES_CASOS, consultarResponsables, crearCaso, editarCaso } from './api';
import { ESTADOS_CASO, type CambioCaso, type Caso } from './contrato';
import { esquemaCaso, type DatosCaso } from './esquemas';
import { Iniciales } from './piezas';

const volver = () => (router.canGoBack() ? router.back() : router.replace('/casos'));
const CAMPOS = ['titulo', 'materia', 'estado', 'clienteId', 'responsableId', 'numeroJudicial', 'descripcion'] as const;

type Props = {
  /** Caso a editar; sin él, es "Nuevo caso". */
  actual?: Caso;
  /** "Nuevo caso para este cliente" (desde la ficha del cliente). */
  clienteInicial?: string;
};

// "Nuevo caso" / "Editar caso" (diseño CasoForm). El cliente se elige de la
// lista de la empresa y el responsable del equipo activo. Adjuntar documentos
// llega con Docs.
export function FormularioCaso({ actual, clienteInicial }: Props) {
  const { top, bottom } = useSafeAreaInsets();
  const cliente = useQueryClient();
  const yo = useSesion((s) => s.usuario?.id);
  const reducido = useMovimientoReducido();
  const [errorGeneral, setErrorGeneral] = useState<string>();
  const [eligiendoCliente, setEligiendoCliente] = useState(false);
  // Si su rol no ve clientes, el selector queda vacío (sin "No tienes permiso" de toda la pantalla).
  const clientes = useQuery({ queryKey: CLAVES_CLIENTES.lista, queryFn: consultarClientes, meta: { accesoPropio: true } });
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
  } = useForm<DatosCaso, unknown, CambioCaso>({
    resolver: zodResolver(esquemaCaso),
    defaultValues: {
      titulo: actual?.titulo ?? '',
      materia: actual?.materia,
      estado: actual?.estado ?? 'en_tramite',
      clienteId: actual ? (actual.cliente?.id ?? null) : (clienteInicial ?? null),
      responsableId: actual?.responsable.id ?? yo ?? '',
      numeroJudicial: actual?.numeroJudicial ?? '',
      descripcion: actual?.descripcion ?? '',
    },
  });
  const [clienteId, responsableId] = useWatch({ control, name: ['clienteId', 'responsableId'] });
  const nombreCliente = clienteId
    ? (clientes.data?.find((c) => c.id === clienteId)?.nombre ?? actual?.cliente?.nombre ?? 'Cliente')
    : null;

  const guardar = handleSubmit(async (cambio) => {
    setErrorGeneral(undefined);
    try {
      const caso = actual ? await editarCaso(actual.id, cambio) : await crearCaso(cambio);
      cliente.setQueryData(CLAVES_CASOS.uno(caso.id), caso);
      void cliente.invalidateQueries({ queryKey: CLAVES_CASOS.lista });
      // El número de casos de cada cliente cambia.
      void cliente.invalidateQueries({ queryKey: ['clientes'] });
      if (actual) {
        avisar('Caso guardado', 'exito');
        volver();
      } else {
        avisar(`Caso N.º ${caso.numero} creado`, 'exito');
        router.replace({ pathname: '/caso/[id]', params: { id: caso.id } });
      }
    } catch (error) {
      setErrorGeneral(aplicarErrorApi(error, setError, CAMPOS));
    }
  });

  return (
    <View style={{ flex: 1, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="dark" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ flexGrow: 1, paddingTop: top + spacing.xs, paddingBottom: bottom + spacing.xl }}>
        <EncabezadoAdmin
          texto={actual ? 'Editar' : 'Nuevo'}
          destacado="caso"
          respaldo="/casos"
          subtitulo={actual ? `N.º ${actual.numero}` : undefined}
        />

        <View style={{ gap: spacing.md, paddingHorizontal: MARGEN_PANTALLA, paddingTop: spacing.sm }}>
          <Controller
            control={control}
            name="titulo"
            render={({ field: { onChange, onBlur, value } }) => (
              <CampoTexto
                etiqueta="Título"
                placeholder="Ej. Despido intempestivo"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.titulo?.message}
              />
            )}
          />

          <View style={{ gap: 8 }}>
            <Texto variante="etiqueta">Materia</Texto>
            <Controller
              control={control}
              name="materia"
              render={({ field: { onChange, value } }) => (
                <View
                  accessibilityRole="radiogroup"
                  accessibilityLabel="Materia"
                  style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {MATERIAS.map(({ valor, titulo }) => (
                    <Chip key={valor} texto={titulo} seleccionado={value === valor} onPress={() => onChange(valor)} />
                  ))}
                </View>
              )}
            />
            {errors.materia && (
              <Texto variante="nota" style={{ color: colors.error }}>
                {errors.materia.message}
              </Texto>
            )}
          </View>

          <View style={{ gap: 8 }}>
            <Texto variante="etiqueta">Cliente</Texto>
            <Presionable
              accessibilityLabel={nombreCliente ? `Cliente: ${nombreCliente}. Cambiar` : 'Seleccionar cliente'}
              onPress={() => setEligiendoCliente(true)}
              style={{
                height: 54,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                paddingHorizontal: 16,
                borderRadius: 16,
                borderWidth: 1.5,
                borderColor: errors.clienteId ? colors.error : colors.borde,
                backgroundColor: colors.superficie,
              }}>
              <Icono nombre="personas" tamano={18} color={colors.textoSecundario} />
              <Texto
                variante="cuerpo"
                numberOfLines={1}
                style={{ flex: 1, color: nombreCliente ? colors.texto : colors.textoSecundario }}>
                {nombreCliente ?? 'Seleccionar cliente'}
              </Texto>
              <Icono nombre="abajo" tamano={16} color={colors.textoSecundario} />
            </Presionable>
            {errors.clienteId && (
              <Texto variante="nota" style={{ color: colors.error }}>
                {errors.clienteId.message}
              </Texto>
            )}
          </View>

          <View style={{ gap: 8 }}>
            <Texto variante="etiqueta">Responsable</Texto>
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel="Responsable"
              style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {(responsables.data ?? []).map((r) => {
                const elegido = r.id === responsableId;
                return (
                  <Presionable
                    key={r.id}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: elegido }}
                    accessibilityLabel={r.nombre}
                    onPress={() => setValue('responsableId', r.id, { shouldDirty: true, shouldValidate: true })}
                    style={{ alignItems: 'center', gap: 4, width: 64 }}>
                    <View style={{ padding: 4 }}>
                      <Iniciales nombre={r.nombre} tamano={40} />
                      {/* El aro es una capa fija que solo cambia su opacidad (regla de selección de fluidez). */}
                      <Animated.View
                        pointerEvents="none"
                        style={[
                          {
                            position: 'absolute',
                            inset: 0,
                            borderRadius: 24,
                            borderWidth: 2,
                            borderColor: colors.acento,
                            opacity: elegido ? 1 : 0,
                          },
                          !reducido && {
                            transitionProperty: 'opacity',
                            transitionDuration: motion.estado,
                            transitionTimingFunction: 'ease-out',
                          },
                        ]}
                      />
                    </View>
                    <Texto
                      variante="nota"
                      numberOfLines={1}
                      style={{ fontSize: 11, color: elegido ? colors.acento : colors.textoSecundario }}>
                      {r.nombre.split(' ')[0]}
                    </Texto>
                  </Presionable>
                );
              })}
            </View>
            {errors.responsableId && (
              <Texto variante="nota" style={{ color: colors.error }}>
                {errors.responsableId.message}
              </Texto>
            )}
          </View>

          <Controller
            control={control}
            name="numeroJudicial"
            render={({ field: { onChange, onBlur, value } }) => (
              <CampoTexto
                etiqueta="N.º de proceso judicial (opcional)"
                placeholder="Ej. 17371-2026-00412"
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={40}
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.numeroJudicial?.message}
              />
            )}
          />

          <View style={{ gap: 8 }}>
            <Texto variante="etiqueta">Estado</Texto>
            <Controller
              control={control}
              name="estado"
              render={({ field: { onChange, value } }) => (
                <SelectorPestanas
                  tipo="opciones"
                  accessibilityLabel="Estado"
                  opciones={ESTADOS_CASO}
                  valor={value}
                  onCambiar={onChange}
                />
              )}
            />
          </View>

          <Controller
            control={control}
            name="descripcion"
            render={({ field: { onChange, onBlur, value } }) => (
              <CampoTexto
                etiqueta="Descripción (opcional)"
                placeholder="Hechos principales y pretensión"
                multiline
                textAlignVertical="top"
                maxLength={2000}
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.descripcion?.message}
              />
            )}
          />

          <Presionable
            accessibilityLabel="Adjuntar documentos, llega pronto"
            onPress={() => avisar('Adjuntar documentos: llega pronto')}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              padding: 14,
              borderRadius: 16,
              borderWidth: 1.5,
              borderStyle: 'dashed',
              borderColor: colors.bordeFuerte,
            }}>
            <Icono nombre="clip" tamano={18} color={colors.acento} />
            <View style={{ flex: 1 }}>
              <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold, fontSize: 14 }}>
                Adjuntar documentos
              </Texto>
              <Texto variante="nota">PDF, foto o escaneo</Texto>
            </View>
            <EtiquetaPronto />
          </Presionable>
        </View>

        <View style={{ flex: 1, minHeight: spacing.xl }} />
        <View style={{ gap: 10, paddingHorizontal: MARGEN_PANTALLA }}>
          <AvisoError mensaje={errorGeneral} />
          <Boton
            titulo={actual ? 'Guardar cambios' : 'Guardar caso'}
            deshabilitado={!!actual && !isDirty}
            cargando={isSubmitting}
            onPress={() => void guardar()}
          />
        </View>
      </ScrollView>

      <HojaOpciones
        visible={eligiendoCliente}
        onCerrar={() => setEligiendoCliente(false)}
        opciones={[
          ...(clientes.data ?? [])
            .slice()
            .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
            .map((c) => ({
              titulo: c.nombre,
              onPress: () => {
                setValue('clienteId', c.id, { shouldDirty: true, shouldValidate: true });
                setEligiendoCliente(false);
              },
            })),
          {
            titulo: 'Sin cliente',
            onPress: () => {
              setValue('clienteId', null, { shouldDirty: true });
              setEligiendoCliente(false);
            },
          },
        ]}
      />
    </View>
  );
}
