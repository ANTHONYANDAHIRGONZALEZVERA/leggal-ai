import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { CLAVES_CLIENTES, consultarCliente } from '@/features/clientes/api';
import { FormularioCliente } from '@/features/clientes/formulario-cliente';
import { colors } from '@/theme';

const volver = () => (router.canGoBack() ? router.back() : router.replace('/clientes'));

// "Editar cliente": el formulario arranca con lo guardado (se dibuja cuando llega).
export default function EditarCliente() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const consulta = useQuery({ queryKey: CLAVES_CLIENTES.uno(id), queryFn: () => consultarCliente(id) });
  const estado = usePantallaDeEstado(consulta, { onVolver: volver });
  if (estado) return estado;
  return consulta.data ? (
    <FormularioCliente actual={consulta.data} />
  ) : (
    <View style={{ flex: 1, backgroundColor: colors.fondo }} />
  );
}
