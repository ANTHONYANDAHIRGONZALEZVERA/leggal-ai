import { ContenidoPestana } from '@/components/contenido-pestana';
import { PantallaTemporal } from '@/components/pantalla-temporal';

export default function Agenda() {
  return (
    <ContenidoPestana>
      <PantallaTemporal titulo="Agenda" tarea="pantalla marcador (F12)" />
    </ContenidoPestana>
  );
}
