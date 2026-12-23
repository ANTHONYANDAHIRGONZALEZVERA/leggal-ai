// Textos de "Términos y privacidad" tal como están en el diseño. Los datos
// entre corchetes los completa ACCONS (F20: la política revisada y publicada
// en una URL pública); hasta entonces se muestran así, a propósito.

export const VIGENCIA = '[FECHA DE VIGENCIA]';

export type SeccionLegal = { titulo: string; texto: string };

export const TERMINOS: SeccionLegal[] = [
  {
    titulo: '1. Uso del servicio',
    texto:
      'Leggal AI es una herramienta de gestión y consulta jurídica para empresas y profesionales. Debes usarla conforme a la ley y a las políticas de tu empresa.',
  },
  {
    titulo: '2. Contenido generado por IA',
    texto:
      'Las respuestas, resúmenes y extracciones son de apoyo y no constituyen asesoría legal autónoma. La revisión y decisión final corresponden al profesional responsable.',
  },
  {
    titulo: '3. Datos multiempresa y aislamiento',
    texto:
      'Cada empresa tiene un espacio independiente. La información de una empresa no es visible para otras y el acceso depende de roles y permisos.',
  },
  {
    titulo: '4. Responsabilidades del usuario',
    texto: 'Mantén tus credenciales seguras, verifica la información antes de usarla y reporta cualquier acceso no autorizado.',
  },
  { titulo: '5. Cambios a estos términos', texto: 'Te avisaremos dentro de la app antes de que un cambio entre en vigencia.' },
];

export const PRIVACIDAD: SeccionLegal[] = [
  {
    titulo: '1. Datos que tratamos',
    texto: 'Datos de tu cuenta, de tu empresa y los documentos que cargas para gestionar tus casos.',
  },
  {
    titulo: '2. Finalidad',
    texto: 'Prestar el servicio, mantener la trazabilidad de los procesos y mejorar el asistente dentro de tu empresa.',
  },
  {
    titulo: '3. Tus derechos',
    texto:
      'Acceso, rectificación, eliminación, oposición y portabilidad, conforme a la Ley Orgánica de Protección de Datos Personales.',
  },
  {
    titulo: '4. Conservación y seguridad',
    texto: 'Aplicamos cifrado y controles de acceso. Conservamos la información el tiempo que exija la ley o tu empresa.',
  },
  { titulo: '5. Contacto', texto: 'Responsable del tratamiento: [RAZÓN SOCIAL] · [CORREO DE PRIVACIDAD]' },
];
