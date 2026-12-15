import { useLocalSearchParams } from 'expo-router';

import { FormularioActividad } from '@/features/agenda/formulario-actividad';

// "Nueva actividad". Llega con ?fecha= (el día elegido en la agenda) o ?casoId=
// (desde el chat o un caso).
export default function NuevaActividad() {
  const { fecha, casoId, titulo } = useLocalSearchParams<{ fecha?: string; casoId?: string; titulo?: string }>();
  return <FormularioActividad fecha={fecha} casoInicial={casoId} tituloInicial={titulo} />;
}
