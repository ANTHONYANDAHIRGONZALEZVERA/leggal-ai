import { quitarAcentos } from '@/utils/texto';

// Preguntas frecuentes de "Ayuda" (diseño Ayuda). Las cinco primeras son las
// del diseño; las de "Cuenta" se agregaron para que ese filtro no quede vacío
// y apuntan a pantallas que ya existen.

export const TEMAS_AYUDA = ['Empresas', 'Asistente IA', 'Documentos', 'Cuenta'] as const;
export type TemaAyuda = (typeof TEMAS_AYUDA)[number];

export type Pregunta = { tema: TemaAyuda; pregunta: string; respuesta: string };

export const PREGUNTAS: Pregunta[] = [
  {
    tema: 'Empresas',
    pregunta: '¿Cómo me uno a mi empresa con un código?',
    respuesta:
      'En Más › Mis empresas › Unirme, ingresa el código o escanea el QR que te compartió el administrador. Tu acceso queda activo cuando lo apruebe.',
  },
  {
    tema: 'Asistente IA',
    pregunta: '¿Cómo reviso las respuestas de la IA?',
    respuesta:
      'Las respuestas y extracciones quedan como pendientes en Validación de la IA. Un abogado las aprueba o corrige antes de usarlas.',
  },
  {
    tema: 'Documentos',
    pregunta: '¿Quién ve mis documentos?',
    respuesta: 'Solo los miembros de tu empresa con permiso sobre ese caso. Cada empresa tiene su información aislada.',
  },
  {
    tema: 'Documentos',
    pregunta: '¿Cómo exporto un informe del caso?',
    respuesta: 'Abre el caso y elige Exportar informe. Puedes generar un PDF para compartir con tu cliente.',
  },
  {
    tema: 'Asistente IA',
    pregunta: '¿Cómo uso el asistente por voz?',
    respuesta:
      'Toca el micrófono en Inicio y habla con normalidad. Verás la transcripción en vivo y puedes cambiar a texto cuando quieras.',
  },
  {
    tema: 'Cuenta',
    pregunta: '¿Cómo cierro mi sesión en otro teléfono?',
    respuesta: 'En Más › Seguridad, toca Cerrar sesión en otros dispositivos. Este teléfono sigue con la sesión abierta.',
  },
  {
    tema: 'Cuenta',
    pregunta: '¿Cómo elimino mi cuenta?',
    respuesta:
      'En Más › Privacidad y datos › Zona de riesgo. Si eres el único Administrador de una empresa, primero pasa la administración a otra persona.',
  },
];

const normalizar = (texto: string) => quitarAcentos(texto).toLowerCase().trim();

/** Filtra por tema y por lo que escribió (en la pregunta o la respuesta, sin importar tildes). */
export function filtrarPreguntas(busqueda: string, tema: TemaAyuda | null) {
  const buscado = normalizar(busqueda);
  return PREGUNTAS.filter(
    (p) => (!tema || p.tema === tema) && (!buscado || normalizar(`${p.pregunta} ${p.respuesta}`).includes(buscado)),
  );
}
