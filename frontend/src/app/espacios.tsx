import { t } from '@lingui/core/macro';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Aparecer } from '@/components/aparecer';
import { AvisoError } from '@/components/aviso-error';
import { Boton } from '@/components/boton';
import { BotonVolver } from '@/components/boton-volver';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { TituloDestacado } from '@/components/titulo-destacado';
import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { consultarYo } from '@/features/auth/api';
import { espaciosParaElegir } from '@/features/espacios/espacios';
import { TarjetaEspacio } from '@/features/espacios/tarjeta-espacio';
import { useCambiarEspacio } from '@/features/espacios/use-cambiar-espacio';
import { claveYo, espacioActivo } from '@/features/inicio/espacio';
import { avisar } from '@/services/avisos';
import { useSesion } from '@/services/sesion';
import { colors, gradients, MARGEN_PANTALLA, spacing } from '@/theme';
import { iniciales } from '@/utils/texto';

// "Elige tu espacio" (F38): desde el selector del Inicio o "Cambiar" en Más.
// Lista solo donde puede entrar: en modo Personal, su espacio personal; en
// modo Empresa, sus empresas y el personal si lo tiene. Al entrar, todo lo
// demás se carga de nuevo con los datos de ese espacio.
export default function Espacios() {
  const { top } = useSafeAreaInsets();
  const usuario = useSesion((s) => s.usuario);
  const yo = useQuery({ queryKey: claveYo, queryFn: consultarYo, staleTime: 60_000 });
  const espacios = yo.data ? espaciosParaElegir(yo.data.empresas) : [];
  const actual = yo.data ? espacioActivo(yo.data) : null;
  const [elegidoId, setElegidoId] = useState<string | null>(null);
  const elegido = espacios.find((e) => e.id === (elegidoId ?? actual?.id)) ?? null;
  const volver = () => (router.canGoBack() ? router.back() : router.replace('/inicio'));
  const cambiar = useCambiarEspacio({ alTerminar: volver });
  const soloPersonal = espacios.length > 0 && espacios.every((e) => e.tipo === 'personal');
  const inicialesPersona = iniciales(usuario?.nombreVisible ?? usuario?.nombre ?? '');
  // Sin sus espacios no hay nada que elegir: "Sin conexión" o "Algo salió mal".
  const estado = usePantallaDeEstado(yo, { onVolver: volver });

  function entrar() {
    if (!elegido) return;
    // El que ya está en uso no necesita pedir nada al servidor.
    if (elegido.id === actual?.id) volver();
    else cambiar.mutate(elegido.id);
  }

  if (estado) return estado;

  return (
    <View style={{ flex: 1, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: top + spacing.xs }}>
        <View style={{ paddingHorizontal: spacing.md }}>
          <BotonVolver respaldo="/inicio" />
        </View>
        <View style={{ flex: 1, paddingHorizontal: MARGEN_PANTALLA, gap: 8, paddingTop: spacing.md }}>
          <TituloDestacado texto={t`Elige tu`} destacado={t`espacio`} />
          <Texto variante="subtitulo">{t`Cada empresa tiene su información aislada y permisos según tu rol.`}</Texto>

          <View accessibilityRole="radiogroup" style={{ gap: 10, paddingTop: 18 }}>
            {yo.isPending && <Texto variante="nota">{t`Cargando tus espacios…`}</Texto>}
            {espacios.map((espacio, i) => {
              return (
                <Aparecer key={espacio.id} retraso={i * 60}>
                  <TarjetaEspacio
                    espacio={espacio}
                    indice={i}
                    inicialesPersona={inicialesPersona}
                    seleccionado={espacio.id === elegido?.id}
                    onPress={() => setElegidoId(espacio.id)}
                  />
                </Aparecer>
              );
            })}
          </View>

          {soloPersonal && (
            <Texto variante="nota" style={{ paddingTop: 6 }}>
              {t`Trabajas en modo personal. Para trabajar con tu equipo, únete a una empresa o regístrala.`}
            </Texto>
          )}
          <Presionable
            style={{ alignSelf: 'flex-start', paddingVertical: 12 }}
            onPress={() => avisar(t`Registrar otra empresa llega pronto`)}>
            <Texto variante="enlace">{t`+ Registrar nueva empresa`}</Texto>
          </Presionable>

          <View style={{ flex: 1, minHeight: spacing.xl }} />
          <View style={{ gap: 12, paddingBottom: spacing.xl }}>
            <AvisoError mensaje={cambiar.error?.message} />
            {elegido && (
              <Boton titulo={t`Entrar a ${elegido.nombre}`} icono="flecha" cargando={cambiar.isPending} onPress={entrar} />
            )}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
