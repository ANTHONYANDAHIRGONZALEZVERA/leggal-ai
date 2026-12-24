import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { CLAVES_AGENDA, consultarActividad } from '@/features/agenda/api';
import { FormularioActividad } from '@/features/agenda/formulario-actividad';
import { colors } from '@/theme';

const volver = () => (router.canGoBack() ? router.back() : router.replace('/agenda'));

// "Editar actividad": el formulario arranca con lo guardado.
export default function EditarActividad() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const consulta = useQuery({ queryKey: CLAVES_AGENDA.una(id), queryFn: () => consultarActividad(id) });
  const estado = usePantallaDeEstado(consulta, { onVolver: volver });
  if (estado) return estado;
  return consulta.data ? (
    <FormularioActividad actual={consulta.data} />
  ) : (
    <View style={{ flex: 1, backgroundColor: colors.fondo }} />
  );
}
