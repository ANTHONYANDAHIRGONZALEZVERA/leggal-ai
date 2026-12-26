import { i18n } from '@lingui/core';

// Nombres de meses y días en el idioma de la app. Sin Intl: Hermes no siempre
// lo trae completo. Se leen al usarse, así siguen al idioma activo.
const MESES = {
  es: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};
const DIAS = {
  es: ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
};
const DIAS_CORTOS = {
  es: ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
};
/** Iniciales de la semana empezando el lunes (la Agenda empieza el lunes). */
const INICIALES = { es: ['L', 'M', 'M', 'J', 'V', 'S', 'D'], en: ['M', 'T', 'W', 'T', 'F', 'S', 'S'] };

const idioma = () => (i18n.locale === 'en' ? 'en' : 'es');

/** Mes completo: "diciembre" / "December" (0 = enero). */
export const nombreMes = (mes: number) => MESES[idioma()][mes] ?? '';
/** Mes corto: "dic" / "Dec". */
export const mesCorto = (mes: number) => nombreMes(mes).slice(0, 3);
/** Día completo: "martes" / "Tuesday" (0 = domingo, como Date.getDay). */
export const nombreDia = (dia: number) => DIAS[idioma()][dia] ?? '';
/** Día corto: "Lun" / "Mon". */
export const diaCorto = (dia: number) => DIAS_CORTOS[idioma()][dia] ?? '';
/** Iniciales de lunes a domingo. */
export const inicialesSemana = () => INICIALES[idioma()];
