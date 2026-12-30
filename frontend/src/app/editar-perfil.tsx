import { t } from '@lingui/core/macro';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Aparecer } from '@/components/aparecer';
import { AvatarPersona } from '@/components/avatar-persona';
import { AvisoError } from '@/components/aviso-error';
import { Boton } from '@/components/boton';
import { CampoTexto } from '@/components/campo-texto';
import { Chip } from '@/components/chip';
import { HojaOpciones } from '@/components/hoja-opciones';
import { Icono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { EncabezadoAdmin } from '@/features/administracion/piezas';
import { claveYo } from '@/features/inicio/espacio';
import { LARGO_MAX_MATRICULA, MATERIAS, ROLES } from '@/features/onboarding/esquemas';
import { useDisponibilidad } from '@/features/onboarding/use-disponibilidad';
import { clavePerfil, consultarPerfil, guardarPerfil, quitarFoto, subirFoto } from '@/features/perfil/api';
import type { CambioPerfil, RespuestaPerfil } from '@/features/perfil/contrato';
import { esquemaEditarPerfil, type DatosEditarPerfil } from '@/features/perfil/esquemas';
import { HojasFotoPerfil } from '@/features/perfil/hojas-foto';
import { useFotoPerfil } from '@/features/perfil/use-foto-perfil';
import type { UsuarioApi } from '@/services/api/contrato';
import { fotoDePerfil } from '@/services/api';
import { ErrorApi } from '@/services/api/errores';
import { aplicarErrorApi } from '@/services/api/errores-formulario';
import { avisar } from '@/services/avisos';
import { useSesion } from '@/services/sesion';
import { colors, fontFamily, gradients, MARGEN_PANTALLA, spacing } from '@/theme';

const volver = () => (router.canGoBack() ? router.back() : router.replace('/mas'));

/** Nombres de los campos en el servidor → en el formulario. */
const CAMPOS_SERVIDOR: Record<string, keyof DatosEditarPerfil> = {
  nombreVisible: 'nombre',
  nombreUsuario: 'usuario',
  telefono: 'telefono',
  rol: 'rol',
  matricula: 'matricula',
};

// "Editar perfil" (diseño EditarPerfil): foto, nombre visible, @usuario,
// teléfono, cargo, matrícula y materias, con las mismas reglas del onboarding.
// El correo se ve pero no se cambia aquí. La foto se guarda apenas se elige
// (POST/DELETE /users/me/avatar), aparte del botón "Guardar cambios".
export default function EditarPerfil() {
  const perfil = useQuery({ queryKey: clavePerfil, queryFn: consultarPerfil });
  const estado = usePantallaDeEstado(perfil, { onVolver: volver });
  if (estado) return estado;
  // El formulario arranca con lo guardado: se dibuja cuando llega.
  return perfil.data ? <Formulario actual={perfil.data} /> : <View style={{ flex: 1, backgroundColor: colors.fondo }} />;
}

function Formulario({ actual }: { actual: RespuestaPerfil }) {
  const { top, bottom } = useSafeAreaInsets();
  const cliente = useQueryClient();
  const [errorGeneral, setErrorGeneral] = useState<string>();
  const [eligiendoCargo, setEligiendoCargo] = useState(false);
  const { usuario, perfil } = actual;
  const foto = useFotoGuardada(usuario);

  const {
    control,
    handleSubmit,
    setValue,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<DatosEditarPerfil, unknown, CambioPerfil>({
    resolver: zodResolver(esquemaEditarPerfil),
    defaultValues: {
      nombre: usuario.nombreVisible ?? usuario.nombre,
      usuario: usuario.nombreUsuario ?? '',
      telefono: perfil.telefono ?? '',
      rol: perfil.perfilProfesional.rol,
      materias: perfil.perfilProfesional.materias,
      matricula: perfil.perfilProfesional.matricula ?? '',
    },
  });
  const [nombre, nombreUsuario, rol] = useWatch({ control, name: ['nombre', 'usuario', 'rol'] });
  // Solo se revisa si lo cambió: el suyo ya es suyo.
  const cambioUsuario = nombreUsuario !== usuario.nombreUsuario;
  const disponibilidad = useDisponibilidad(cambioUsuario ? nombreUsuario : '');

  const guardar = handleSubmit(async (cambio) => {
    setErrorGeneral(undefined);
    if (cambioUsuario && disponibilidad === 'ocupado') {
      setError('usuario', { message: t`Ya está en uso. Prueba otro.` }, { shouldFocus: true });
      return;
    }
    try {
      const respuesta = await guardarPerfil(cambio);
      useSesion.getState().actualizarUsuario(respuesta.usuario);
      cliente.setQueryData(clavePerfil, respuesta);
      void cliente.invalidateQueries({ queryKey: claveYo });
      avisar(t`Perfil guardado`, 'exito');
      volver();
    } catch (error) {
      // Los campos del servidor se llaman distinto que los del formulario.
      const traducido =
        error instanceof ErrorApi && error.campos
          ? new ErrorApi(error.codigo, error.estado, error.message, Object.fromEntries(Object.entries(error.campos).map(([c, m]) => [CAMPOS_SERVIDOR[c] ?? c, m])))
          : error;
      setErrorGeneral(aplicarErrorApi(traducido, setError, ['nombre', 'usuario', 'telefono', 'rol', 'matricula']));
    }
  });

  const cargo = ROLES.find((r) => r.valor === rol)?.titulo ?? t`Elige tu cargo`;

  return (
    <View style={{ flex: 1, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, paddingTop: top + spacing.xs, paddingBottom: bottom + spacing.xl }}>
        <EncabezadoAdmin texto={t`Editar`} destacado={t`perfil`} respaldo="/mas" />

        <Aparecer style={{ alignItems: 'center', gap: 10, paddingVertical: spacing.sm }}>
          <AvatarPersona nombre={nombre} foto={foto.url} tamano={96} cargando={foto.guardando} onCambiar={foto.flujo.hoja.abrir} />
          {foto.error && (
            <Texto variante="nota" accessibilityLiveRegion="polite" style={{ color: colors.error, textAlign: 'center', paddingHorizontal: MARGEN_PANTALLA }}>
              {foto.error}
            </Texto>
          )}
        </Aparecer>

        <Aparecer retraso={60} style={{ gap: 14, paddingHorizontal: MARGEN_PANTALLA }}>
          <Controller
            control={control}
            name="nombre"
            render={({ field: { onChange, onBlur, value } }) => (
              <CampoTexto etiqueta={t`Nombre visible`} autoCapitalize="words" autoComplete="name" value={value} onChangeText={onChange} onBlur={onBlur} error={errors.nombre?.message} />
            )}
          />
          <View style={{ gap: 6 }}>
            <Controller
              control={control}
              name="usuario"
              render={({ field: { onChange, onBlur, value } }) => (
                <CampoTexto
                  etiqueta={t`Usuario`}
                  prefijo="@"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="username"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.usuario?.message}
                />
              )}
            />
            {cambioUsuario && !errors.usuario && (disponibilidad === 'disponible' || disponibilidad === 'ocupado' || disponibilidad === 'revisando') && (
              <Texto
                variante="nota"
                accessibilityLiveRegion="polite"
                style={{ fontFamily: fontFamily.bold, color: disponibilidad === 'disponible' ? colors.exito : disponibilidad === 'ocupado' ? colors.error : colors.textoSecundario }}>
                {disponibilidad === 'disponible' ? t`Disponible` : disponibilidad === 'ocupado' ? t`Ya está en uso. Prueba otro.` : t`Revisando…`}
              </Texto>
            )}
          </View>

          <View style={{ gap: 6 }}>
            <Texto variante="etiqueta">{t`Correo`}</Texto>
            <View
              accessible
              accessibilityLabel={usuario.correoVerificado ? t`Correo: ${usuario.correo}, verificado` : t`Correo: ${usuario.correo}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 54, paddingHorizontal: spacing.md, borderRadius: 16, borderWidth: 1.5, borderColor: colors.borde, backgroundColor: colors.superficieTenue }}>
              <Texto variante="cuerpo" numberOfLines={1} style={{ flex: 1, color: colors.textoSecundario }}>
                {usuario.correo}
              </Texto>
              {usuario.correoVerificado && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: colors.tonos.turquesa.fondo }}>
                  <Icono nombre="check" tamano={11} color={colors.exito} />
                  <Texto variante="nota" style={{ fontSize: 11, color: colors.exito, fontFamily: fontFamily.extrabold }}>
                    {t`Verificado`}
                  </Texto>
                </View>
              )}
            </View>
          </View>

          <Controller
            control={control}
            name="telefono"
            render={({ field: { onChange, onBlur, value } }) => (
              <CampoTexto etiqueta={t`Teléfono (opcional)`} placeholder="+593 …" keyboardType="phone-pad" autoComplete="tel" value={value} onChangeText={onChange} onBlur={onBlur} error={errors.telefono?.message} />
            )}
          />

          <View style={{ gap: 6 }}>
            <Texto variante="etiqueta">{t`Cargo`}</Texto>
            <Presionable
              accessibilityLabel={t`Cargo: ${cargo}. Cambiar`}
              onPress={() => setEligiendoCargo(true)}
              style={{ flexDirection: 'row', alignItems: 'center', height: 54, paddingHorizontal: spacing.md, borderRadius: 16, borderWidth: 1.5, borderColor: colors.borde, backgroundColor: colors.superficie }}>
              <Texto variante="cuerpo" style={{ flex: 1 }}>
                {cargo}
              </Texto>
              <Icono nombre="abajo" tamano={16} color={colors.textoSecundario} />
            </Presionable>
          </View>

          {rol === 'abogado' && (
            <Controller
              control={control}
              name="matricula"
              render={({ field: { onChange, onBlur, value } }) => (
                <CampoTexto
                  etiqueta={t`Matrícula profesional (opcional)`}
                  placeholder={t`N.º de matrícula del Foro de Abogados`}
                  autoCapitalize="characters"
                  maxLength={LARGO_MAX_MATRICULA}
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.matricula?.message}
                />
              )}
            />
          )}

          <View style={{ gap: 8 }}>
            <Texto variante="etiqueta">{t`Materias`}</Texto>
            <Controller
              control={control}
              name="materias"
              render={({ field: { onChange, value } }) => (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {MATERIAS.map(({ valor, titulo }) => {
                    const elegida = value.includes(valor);
                    return <Chip key={valor} texto={titulo} seleccionado={elegida} onPress={() => onChange(elegida ? value.filter((m) => m !== valor) : [...value, valor])} />;
                  })}
                </View>
              )}
            />
          </View>
        </Aparecer>

        <View style={{ flex: 1, minHeight: spacing.xl }} />
        <View style={{ gap: 10, paddingHorizontal: MARGEN_PANTALLA }}>
          <AvisoError mensaje={errorGeneral} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Boton titulo={t`Cancelar`} variante="blanco" onPress={volver} style={{ flex: 1 }} />
            <Boton titulo={t`Guardar cambios`} variante="morado" deshabilitado={!isDirty} cargando={isSubmitting} onPress={() => void guardar()} style={{ flex: 1.4 }} />
          </View>
        </View>
      </ScrollView>

      <HojasFotoPerfil flujo={foto.flujo} />

      <HojaOpciones
        visible={eligiendoCargo}
        onCerrar={() => setEligiendoCargo(false)}
        titulo={t`Cargo`}
        opciones={ROLES.map((r) => ({
          titulo: r.titulo,
          elegida: r.valor === rol,
          onPress: () => {
            setValue('rol', r.valor, { shouldDirty: true, shouldValidate: true });
            setEligiendoCargo(false);
          },
        }))}
      />
    </View>
  );
}

/**
 * Foto de "Editar perfil": la sube o la quita apenas se elige y deja al día la
 * sesión (Más e Inicio la muestran) y la consulta del perfil.
 */
function useFotoGuardada(usuario: UsuarioApi) {
  const cliente = useQueryClient();
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string>();
  const url = fotoDePerfil(usuario.fotoUrl);

  function alDia(nuevo: UsuarioApi) {
    useSesion.getState().actualizarUsuario(nuevo);
    cliente.setQueryData<RespuestaPerfil>(clavePerfil, (antes) => antes && { ...antes, usuario: nuevo });
  }

  async function guardar(accion: () => Promise<void>, exito: string) {
    setError(undefined);
    setGuardando(true);
    try {
      await accion();
      avisar(exito, 'exito');
    } catch (e) {
      // Un 400 trae el motivo en campos.foto (tipo de archivo): se dice con las palabras de la app.
      setError(e instanceof ErrorApi && e.campos?.foto ? t`Elige una foto en JPG, PNG o WEBP.` : e instanceof Error ? e.message : t`No se pudo guardar la foto.`);
    } finally {
      setGuardando(false);
    }
  }

  const flujo = useFotoPerfil({
    foto: url,
    alElegir: (uri) => void guardar(async () => alDia((await subirFoto(uri)).usuario), t`Foto actualizada`),
    alQuitar: () =>
      void guardar(async () => {
        await quitarFoto();
        alDia({ ...usuario, fotoUrl: null });
      }, t`Foto quitada`),
  });

  return { url, guardando, error: error ?? flujo.error, flujo };
}
