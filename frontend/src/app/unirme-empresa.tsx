import { t } from '@lingui/core/macro';
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BotonVolver } from '@/components/boton-volver';
import { SelectorPestanas } from '@/components/selector-pestanas';
import { TituloDestacado } from '@/components/titulo-destacado';
import type { SolicitudAcceso } from '@/features/empresas/contrato';
import { PestanaCrear } from '@/features/empresas/pestana-crear';
import { PestanaUnirme } from '@/features/empresas/pestana-unirme';
import { olvidarEmpresaAnterior } from '@/features/espacios/use-cambiar-espacio';
import { claveYo } from '@/features/inicio/espacio';
import { avisar } from '@/services/avisos';
import { colors, gradients, MARGEN_PANTALLA, spacing } from '@/theme';

type Pestana = 'unirme' | 'crear';
const PESTANAS = [
  { valor: 'unirme', get titulo() { return t`Unirme con código`; } },
  { valor: 'crear', get titulo() { return t`Crear empresa`; } },
] as const satisfies readonly { valor: Pestana; titulo: string }[];

// "Unirme a otra empresa" y "Crear empresa" para quien ya terminó el
// onboarding (Mis empresas, Elige tu espacio). Las mismas pestañas del 4/5
// (diseño UnirEmpresa), sin la barra de pasos: al terminar entra a la empresa
// o vuelve con la solicitud enviada.
export default function UnirmeEmpresa() {
  const { top } = useSafeAreaInsets();
  const cliente = useQueryClient();
  const { pestana: inicial } = useLocalSearchParams<{ pestana?: Pestana }>();
  const [pestana, setPestana] = useState<Pestana>(inicial === 'crear' ? 'crear' : 'unirme');

  // Los tokens nuevos (con la empresa nueva) ya los guardó el cliente de la API.
  const entrar = async (nombre: string) => {
    await olvidarEmpresaAnterior(cliente);
    router.dismissTo('/inicio');
    avisar(t`Ya estás en ${nombre}`);
  };
  const alSolicitar = async (solicitud: SolicitudAcceso) => {
    if (solicitud.estado === 'aprobada') return entrar(solicitud.empresa.nombre);
    // Sigue en su espacio; Mis empresas la muestra "En espera".
    await cliente.invalidateQueries({ queryKey: claveYo });
    if (router.canGoBack()) router.back();
    else router.replace('/mis-empresas');
    avisar(t`Enviamos tu solicitud a ${solicitud.empresa.nombre}. Te avisaremos cuando la aprueben.`);
  };

  return (
    <View style={{ flex: 1, paddingTop: top + spacing.xs, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ flexGrow: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: spacing.md }}>
          <BotonVolver respaldo="/mis-empresas" />
          <TituloDestacado variante="tituloBarra" texto={t`Otra`} destacado={t`empresa`} style={{ flex: 1 }} />
        </View>
        <View style={{ flex: 1, paddingHorizontal: MARGEN_PANTALLA, paddingTop: 16 }}>
          <SelectorPestanas opciones={PESTANAS} valor={pestana} onCambiar={setPestana} />
          {pestana === 'unirme' ? (
            <PestanaUnirme alSolicitar={alSolicitar} />
          ) : (
            <PestanaCrear alCrear={(empresa) => entrar(empresa.nombre)} />
          )}
        </View>
      </ScrollView>
    </View>
  );
}
