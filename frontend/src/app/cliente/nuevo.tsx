import { useLocalSearchParams } from 'expo-router';

import { FormularioCliente } from '@/features/clientes/formulario-cliente';

// "Nuevo cliente". Arranca en la pestaña que estaba viendo (Personas o Empresas).
export default function NuevoCliente() {
  const { tipo } = useLocalSearchParams<{ tipo?: string }>();
  return <FormularioCliente tipoInicial={tipo === 'empresa' ? 'empresa' : 'persona'} />;
}
