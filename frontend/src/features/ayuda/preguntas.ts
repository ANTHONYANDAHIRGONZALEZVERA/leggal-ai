import { t } from '@lingui/core/macro';
import { quitarAcentos } from '@/utils/texto';

// Preguntas frecuentes de "Ayuda" (diseño Ayuda). Las cinco primeras son las
// del diseño; las de "Cuenta" se agregaron para que ese filtro no quede vacío
// y apuntan a pantallas que ya existen.

export const TEMAS_AYUDA = ['Empresas', 'Asistente IA', 'Documentos', 'Cuenta'] as const;
export type TemaAyuda = (typeof TEMAS_AYUDA)[number];

/** Cómo se muestra cada tema (la clave queda en español). */
export const TITULO_TEMA: Record<TemaAyuda, string> = {
  get Empresas() { return t`Empresas`; },
  get 'Asistente IA'() { return t`Asistente IA`; },
  get Documentos() { return t`Documentos`; },
  get Cuenta() { return t`Cuenta`; },
};

export type Pregunta = { tema: TemaAyuda; pregunta: string; respuesta: string };

export const PREGUNTAS: Pregunta[] = [
  {
    tema: 'Empresas',
    get pregunta() { return t`¿Cómo me uno a mi empresa con un código?`; },
    get respuesta() {
      return t`En Más › Mis empresas › Unirme, ingresa el código o escanea el QR que te compartió el administrador. Tu acceso queda activo cuando lo apruebe.`;
    },
  },
  {
    tema: 'Asistente IA',
    get pregunta() { return t`¿Cómo reviso las respuestas de la IA?`; },
    get respuesta() {
      return t`Las respuestas y extracciones quedan como pendientes en Validación de la IA. Un abogado las aprueba o corrige antes de usarlas.`;
    },
  },
  {
    tema: 'Documentos',
    get pregunta() { return t`¿Quién ve mis documentos?`; },
    get respuesta() {
      return t`Solo los miembros de tu empresa con permiso sobre ese caso. Cada empresa tiene su información aislada.`;
    },
  },
  {
    tema: 'Documentos',
    get pregunta() { return t`¿Cómo exporto un informe del caso?`; },
    get respuesta() {
      return t`Abre el caso y elige Exportar informe. Puedes generar un PDF para compartir con tu cliente.`;
    },
  },
  {
    tema: 'Asistente IA',
    get pregunta() { return t`¿Cómo uso el asistente por voz?`; },
    get respuesta() {
      return t`Toca el micrófono en Inicio y habla con normalidad. Verás la transcripción en vivo y puedes cambiar a texto cuando quieras.`;
    },
  },
  {
    tema: 'Cuenta',
    get pregunta() { return t`¿Cómo cierro mi sesión en otro teléfono?`; },
    get respuesta() {
      return t`En Más › Seguridad, toca Cerrar sesión en otros dispositivos. Este teléfono sigue con la sesión abierta.`;
    },
  },
  {
    tema: 'Cuenta',
    get pregunta() { return t`¿Cómo elimino mi cuenta?`; },
    get respuesta() {
      return t`En Más › Privacidad y datos › Zona de riesgo. Si eres el único Administrador de una empresa, primero pasa la administración a otra persona.`;
    },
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
