import { t } from '@lingui/core/macro';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AvisoError } from '@/components/aviso-error';
import { Boton } from '@/components/boton';
import { CampoTexto } from '@/components/campo-texto';
import { SelectorPestanas } from '@/components/selector-pestanas';
import { EncabezadoAdmin } from '@/features/administracion/piezas';
import { aplicarErrorApi } from '@/services/api/errores-formulario';
import { avisar } from '@/services/avisos';
import { colors, gradients, MARGEN_PANTALLA, spacing } from '@/theme';

import { CLAVES_CLIENTES, crearCliente, editarCliente } from './api';
import { TIPOS_CLIENTE, type CambioCliente, type Cliente, type TipoCliente } from './contrato';
import { esquemaCliente, largoIdentificacion, type DatosCliente } from './esquemas';

const volver = () => (router.canGoBack() ? router.back() : router.replace('/clientes'));
const CAMPOS = ['nombre', 'identificacion', 'contactoPrincipal', 'correo', 'telefono', 'direccion', 'notas'] as const;

// "Nuevo cliente" / "Editar cliente" (diseño ClienteForm). Persona natural:
// nombres y cédula (10 dígitos). Empresa: razón social, RUC (13) y contacto
// principal. Cédula y RUC se revisan sin internet, igual que en "Crear empresa".
export function FormularioCliente({ actual, tipoInicial = 'persona' }: { actual?: Cliente; tipoInicial?: TipoCliente }) {
  const { top, bottom } = useSafeAreaInsets();
  const cliente = useQueryClient();
  const [errorGeneral, setErrorGeneral] = useState<string>();
  const {
    control,
    handleSubmit,
    setError,
    clearErrors,
    setValue,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<DatosCliente, unknown, CambioCliente>({
    resolver: zodResolver(esquemaCliente),
    defaultValues: {
      tipo: actual?.tipo ?? tipoInicial,
      nombre: actual?.nombre ?? '',
      identificacion: actual?.identificacion ?? '',
      contactoPrincipal: actual?.contactoPrincipal ?? '',
      correo: actual?.correo ?? '',
      telefono: actual?.telefono ?? '',
      direccion: actual?.direccion ?? '',
      notas: actual?.notas ?? '',
    },
  });
  const tipo = useWatch({ control, name: 'tipo' });
  const esEmpresa = tipo === 'empresa';

  const guardar = handleSubmit(async (cambio) => {
    setErrorGeneral(undefined);
    try {
      const guardado = actual ? await editarCliente(actual.id, cambio) : await crearCliente(cambio);
      cliente.setQueryData(CLAVES_CLIENTES.uno(guardado.id), guardado);
      void cliente.invalidateQueries({ queryKey: CLAVES_CLIENTES.lista });
      // El nombre del cliente se ve en los casos.
      if (actual) void cliente.invalidateQueries({ queryKey: ['casos'] });
      if (actual) {
        avisar(t`Cliente guardado`, 'exito');
        volver();
      } else {
        avisar(t`${guardado.nombre} se agregó a tus clientes`, 'exito');
        router.replace({ pathname: '/cliente/[id]', params: { id: guardado.id } });
      }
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
        <EncabezadoAdmin texto={actual ? t`Editar` : t`Nuevo`} destacado={t`cliente`} respaldo="/clientes" />

        <View style={{ gap: spacing.md, paddingHorizontal: MARGEN_PANTALLA, paddingTop: spacing.sm }}>
          <SelectorPestanas
            opciones={TIPOS_CLIENTE}
            valor={tipo}
            accessibilityLabel={t`Tipo de cliente`}
            onCambiar={(nuevo) => {
              // Cédula y RUC no se mezclan: al cambiar de tipo se vuelve a escribir.
              setValue('tipo', nuevo, { shouldDirty: true });
              setValue('identificacion', '', { shouldDirty: true });
              clearErrors();
            }}
          />

          <Controller
            control={control}
            name="nombre"
            render={({ field: { onChange, onBlur, value } }) => (
              <CampoTexto
                etiqueta={esEmpresa ? t`Razón social` : t`Nombres y apellidos`}
                placeholder={esEmpresa ? t`Ej. Comercial Andina S.A.` : t`Ej. Ana María Rivas`}
                autoCapitalize="words"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.nombre?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="identificacion"
            render={({ field: { onChange, onBlur, value } }) => (
              <CampoTexto
                etiqueta={esEmpresa ? t`RUC (13 dígitos)` : t`Cédula (10 dígitos)`}
                keyboardType="number-pad"
                maxLength={largoIdentificacion(tipo)}
                value={value}
                onChangeText={(t) => onChange(t.replace(/\D/g, ''))}
                onBlur={onBlur}
                error={errors.identificacion?.message}
              />
            )}
          />
          {esEmpresa && (
            <Controller
              control={control}
              name="contactoPrincipal"
              render={({ field: { onChange, onBlur, value } }) => (
                <CampoTexto
                  etiqueta={t`Contacto principal (opcional)`}
                  placeholder={t`Nombre de quien atiende`}
                  autoCapitalize="words"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.contactoPrincipal?.message}
                />
              )}
            />
          )}
          <Controller
            control={control}
            name="correo"
            render={({ field: { onChange, onBlur, value } }) => (
              <CampoTexto
                etiqueta={t`Correo (opcional)`}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.correo?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="telefono"
            render={({ field: { onChange, onBlur, value } }) => (
              <CampoTexto
                etiqueta={t`Teléfono (opcional)`}
                placeholder="+593 …"
                keyboardType="phone-pad"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.telefono?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="direccion"
            render={({ field: { onChange, onBlur, value } }) => (
              <CampoTexto
                etiqueta={t`Dirección (opcional)`}
                autoCapitalize="sentences"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.direccion?.message}
              />
            )}
          />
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
            titulo={actual ? t`Guardar cambios` : t`Guardar cliente`}
            deshabilitado={!!actual && !isDirty}
            cargando={isSubmitting}
            onPress={() => void guardar()}
          />
        </View>
      </ScrollView>
    </View>
  );
}
