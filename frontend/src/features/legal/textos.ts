import { t } from '@lingui/core/macro';
// Textos de "Términos y privacidad" tal como están en el diseño. Los datos
// entre corchetes los completa ACCONS (F20: la política revisada y publicada
// en una URL pública); hasta entonces se muestran así, a propósito.

export const VIGENCIA = '[FECHA DE VIGENCIA]';

export type SeccionLegal = { titulo: string; texto: string };

export const TERMINOS: SeccionLegal[] = [
  {
    get titulo() { return t`1. Uso del servicio`; },
    get texto() {
      return t`Leggal AI es una herramienta de gestión y consulta jurídica para empresas y profesionales. Debes usarla conforme a la ley y a las políticas de tu empresa.`;
    },
  },
  {
    get titulo() { return t`2. Contenido generado por IA`; },
    get texto() {
      return t`Las respuestas, resúmenes y extracciones son de apoyo y no constituyen asesoría legal autónoma. La revisión y decisión final corresponden al profesional responsable.`;
    },
  },
  {
    get titulo() { return t`3. Datos multiempresa y aislamiento`; },
    get texto() {
      return t`Cada empresa tiene un espacio independiente. La información de una empresa no es visible para otras y el acceso depende de roles y permisos.`;
    },
  },
  {
    get titulo() { return t`4. Responsabilidades del usuario`; },
    get texto() {
      return t`Mantén tus credenciales seguras, verifica la información antes de usarla y reporta cualquier acceso no autorizado.`;
    },
  },
  {
    get titulo() { return t`5. Cambios a estos términos`; },
    get texto() { return t`Te avisaremos dentro de la app antes de que un cambio entre en vigencia.`; },
  },
];

export const PRIVACIDAD: SeccionLegal[] = [
  {
    get titulo() { return t`1. Datos que tratamos`; },
    get texto() { return t`Datos de tu cuenta, de tu empresa y los documentos que cargas para gestionar tus casos.`; },
  },
  {
    get titulo() { return t`2. Finalidad`; },
    get texto() {
      return t`Prestar el servicio, mantener la trazabilidad de los procesos y mejorar el asistente dentro de tu empresa.`;
    },
  },
  {
    get titulo() { return t`3. Tus derechos`; },
    get texto() {
      return t`Acceso, rectificación, eliminación, oposición y portabilidad, conforme a la Ley Orgánica de Protección de Datos Personales.`;
    },
  },
  {
    get titulo() { return t`4. Conservación y seguridad`; },
    get texto() {
      return t`Aplicamos cifrado y controles de acceso. Conservamos la información el tiempo que exija la ley o tu empresa.`;
    },
  },
  {
    get titulo() { return t`5. Contacto`; },
    get texto() { return t`Responsable del tratamiento: [RAZÓN SOCIAL] · [CORREO DE PRIVACIDAD]`; },
  },
];
