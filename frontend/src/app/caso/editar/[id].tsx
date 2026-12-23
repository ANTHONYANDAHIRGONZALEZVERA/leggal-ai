import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { CLAVES_CASOS, consultarCaso } from '@/features/casos/api';
import { FormularioCaso } from '@/features/casos/formulario-caso';
import { colors } from '@/theme';

const volver = () => (router.canGoBack() ? router.back() : router.replace('/casos'));

// "Editar caso": el formulario arranca con lo guardado (se dibuja cuando llega).
export default function EditarCaso() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const consulta = useQuery({ queryKey: CLAVES_CASOS.uno(id), queryFn: () => consultarCaso(id) });
  const estado = usePantallaDeEstado(consulta, { onVolver: volver });
  if (estado) return estado;
  return consulta.data ? <FormularioCaso actual={consulta.data} /> : <View style={{ flex: 1, backgroundColor: colors.fondo }} />;
}
