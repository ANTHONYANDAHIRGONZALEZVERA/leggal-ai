import type { Href } from 'expo-router';

// El Splash es la portada de la app: se ve solo al abrirla sin sesión. Si la
// persona sale después (cerrar sesión, "atrás" en el paso 1/5 o la sesión
// cerrada desde otro lado), vuelve directo a "Bienvenido de nuevo".

let appAbierta = false;
// El Tour (F32) se ve una vez: al terminar el onboarding, antes del Inicio.
let tourPendiente = false;

/** Primera pantalla de quien no tiene sesión: el Splash solo al abrir la app. */
export const entradaInvitado = (): Href => (appAbierta ? '/iniciar-sesion' : '/splash');

/** Ya estuvo dentro con sesión (lo marca app/_layout.tsx). */
export function marcarAppAbierta() {
  appAbierta = true;
}

/** Primera pantalla de quien ya está dentro: el Tour si acaba de terminar el onboarding. */
export const entradaApp = (): Href => (tourPendiente ? '/tour' : '/inicio');

/** Lo llama el envío del onboarding: lo siguiente es el Tour. */
export function marcarTourPendiente() {
  tourPendiente = true;
}

/** "Omitir" o "Empezar": el Tour no se vuelve a mostrar. */
export function terminarTour() {
  tourPendiente = false;
}

/** Solo pruebas: como si la app se abriera de nuevo. */
export function reiniciarEntrada() {
  appAbierta = false;
  tourPendiente = false;
}
