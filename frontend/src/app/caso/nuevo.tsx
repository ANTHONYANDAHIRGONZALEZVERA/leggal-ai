import { useLocalSearchParams } from 'expo-router';

import { FormularioCaso } from '@/features/casos/formulario-caso';

// "Nuevo caso". Con ?clienteId= llega desde la ficha del cliente con él ya elegido.
export default function NuevoCaso() {
  const { clienteId } = useLocalSearchParams<{ clienteId?: string }>();
  return <FormularioCaso clienteInicial={clienteId} />;
}
