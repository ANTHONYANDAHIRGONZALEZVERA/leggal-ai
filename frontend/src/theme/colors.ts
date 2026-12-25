// Colores del diseño "Leggal AI — App móvil" en sus dos temas. El claro es el
// del diseño; el oscuro sale del Splash (fondo #120F26 y morados claros), que
// ya era oscuro.
//
// Cómo cambia el tema sin tocar cada pantalla: `colors` y `gradients` son un
// solo objeto para toda la app y `aplicarTema` reemplaza sus valores ADENTRO
// de ese mismo objeto. Después la raíz vuelve a montar las pantallas
// (app/_layout.tsx) y cada una lee los colores nuevos.
// `aplicarTema` está en theme/tema.ts porque también cambia la tipografía.
// Regla para no quedar con colores viejos: leer `colors.x` al dibujar. Fuera de
// un componente (constantes del módulo) solo guardar objetos, como
// `colors.tonos.violeta`, que se actualizan solos; nunca un color suelto.

const claro = {
  texto: '#17142E',
  textoSecundario: '#5E5A78',
  etiqueta: '#3A3560',
  acento: '#4B2FE0',
  acentoOscuro: '#2F1BA8',
  acentoClaro: '#7C5CFF',
  /** Morado de los fondos con letra blanca (chip elegido, casilla, interruptor). */
  acentoFondo: '#4B2FE0',
  fondo: '#F4F1FA',
  fondoBrillo: '#E6DEFF',
  superficie: '#FFFFFF',
  superficieVidrio: 'rgba(255,255,255,0.85)',
  /** Borde de los vidrios (sugerencias de Inicio). */
  bordeVidrio: 'rgba(255,255,255,0.95)',
  /** El fondo sin opacidad: final de los difuminados sobre el fondo. */
  fondoTransparente: 'rgba(244,241,250,0)',
  /** Superficie hundida dentro de una tarjeta (pistas de selectores, barras vacías). */
  superficieSuave: '#EEEAF6',
  /** Fondo casi blanco de la barra de pestañas y de tarjetas apagadas. */
  superficieTenue: '#FBFAFE',
  /** Parte vacía de barras y pistas (velocidad, selectores, progreso). */
  pista: '#E8E3F5',
  /** Interruptor apagado y bordes de lo deshabilitado. */
  apagado: '#D6D0EA',
  /** La opción elegida de un selector: resalta sobre `pista` (blanca en claro, más clara en oscuro). */
  elegido: '#FFFFFF',
  borde: '#E1DBF5',
  bordeFuerte: '#B9AEF0',
  separador: '#DCD5F0',
  verdeAzulado: '#0E8FA3',
  verdeAzuladoOscuro: '#0B7A8B',
  exito: '#0B6F7E',
  error: '#C2334D',
  /** Texto e íconos sobre `inverso`, el morado o un degradado: siempre blanco. */
  sobreOscuro: '#FFFFFF',
  /** Texto secundario sobre `inverso` (no `apagado`: en oscuro es casi igual al fondo). */
  sobreOscuroSuave: '#D6D0EA',
  /** Capa semitransparente sobre una foto o una vista mientras algo carga. */
  velo: 'rgba(23,20,46,0.45)',
  /** Texto sobre una esfera (el centro del grafo): la esfera es clara en los dos temas. */
  sobreEsfera: '#17142E',
  sobreEsferaSuave: '#3A3560',
  /** Fondo oscuro de avisos, botones negros y chips elegidos (en los dos temas). */
  inverso: '#17142E',
  /**
   * Tonos de íconos, insignias y estados (Más, Mis empresas…): fondo suave,
   * color del ícono y texto, más oscuro para que se lea en letra chica.
   */
  tonos: {
    violeta: { fondo: '#ECE7FF', color: '#4B2FE0', texto: '#4B2FE0', fuerte: '#3B23C4', borde: '#D9D0FF' },
    turquesa: { fondo: '#DDF4F6', color: '#0B7A8B', texto: '#0B7A8B', fuerte: '#0B6F7E', borde: '#B5E3E9' },
    rosa: { fondo: '#FCE7F3', color: '#B0287A', texto: '#B0287A', fuerte: '#9A1F69', borde: '#F2C6DA' },
    azul: { fondo: '#E4ECFF', color: '#2B55C9', texto: '#2B55C9', fuerte: '#2B55C9', borde: '#C5D4FF' },
    ambar: { fondo: '#FFF1DC', color: '#A15C00', texto: '#7A4300', fuerte: '#7A4300', borde: '#F5D9A8' },
    /** Riesgos del grafo: el mismo rojo que los errores. */
    rojo: { fondo: '#FDE8EC', color: '#C2334D', texto: '#A82840', fuerte: '#A82840', borde: '#F5C2CC' },
  },
  splash: {
    fondo: '#120F26',
    texto: '#D3CDEE',
    acento: '#C9BEFF',
    tenue: '#ABA4CF',
    vidrio: 'rgba(255,255,255,0.2)',
    bordeVidrio: 'rgba(255,255,255,0.4)',
    pista: 'rgba(255,255,255,0.18)',
  },
};

export type Paleta = typeof claro;

const oscuro: Paleta = {
  texto: '#F1EEFF',
  textoSecundario: '#ABA4CF',
  etiqueta: '#CFC8EE',
  acento: '#A897FF',
  acentoOscuro: '#C9BEFF',
  acentoClaro: '#7C5CFF',
  acentoFondo: '#6A50F0',
  fondo: '#0F0C1F',
  fondoBrillo: '#2A2160',
  superficie: '#1B1733',
  superficieVidrio: 'rgba(27,23,51,0.88)',
  bordeVidrio: 'rgba(255,255,255,0.10)',
  fondoTransparente: 'rgba(15,12,31,0)',
  superficieSuave: '#26213F',
  superficieTenue: '#16122B',
  pista: '#2E2850',
  apagado: '#3D3766',
  elegido: '#3A3366',
  borde: '#2E2850',
  bordeFuerte: '#5A4FA0',
  separador: '#2A2547',
  verdeAzulado: '#4CC4D4',
  verdeAzuladoOscuro: '#6FD3E0',
  exito: '#5FD0C0',
  error: '#FF7A90',
  sobreOscuro: '#FFFFFF',
  sobreOscuroSuave: '#CFC8EE',
  velo: 'rgba(0,0,0,0.5)',
  sobreEsfera: '#17142E',
  sobreEsferaSuave: '#3A3560',
  inverso: '#3A3366',
  tonos: {
    violeta: { fondo: '#2A2160', color: '#B3A4FF', texto: '#C9BEFF', fuerte: '#C9BEFF', borde: '#4A3D99' },
    turquesa: { fondo: '#12363E', color: '#5FD0DE', texto: '#7ADCE8', fuerte: '#7ADCE8', borde: '#1F5560' },
    rosa: { fondo: '#3B1530', color: '#F27BC0', texto: '#F59BD0', fuerte: '#F59BD0', borde: '#6B2A54' },
    azul: { fondo: '#17264D', color: '#86A6FF', texto: '#A3BBFF', fuerte: '#A3BBFF', borde: '#2C407A' },
    ambar: { fondo: '#38280F', color: '#F2B04D', texto: '#F5C26B', fuerte: '#F5C26B', borde: '#5E4519' },
    rojo: { fondo: '#3D1620', color: '#FF7A90', texto: '#FF95A7', fuerte: '#FF95A7', borde: '#6E2A39' },
  },
  splash: claro.splash,
};

// Degradados como cadenas CSS: React Native 0.88 los dibuja de forma nativa
// con la propiedad `backgroundImage`, sin librerías extra.
const degradadosClaros = {
  botonMorado: 'linear-gradient(140deg, #4B2FE0, #7C5CFF)',
  logo: 'linear-gradient(140deg, #5B3DF5, #0E8FA3)',
  progreso: 'linear-gradient(90deg, #4B2FE0, #7C5CFF)',
  medidor: 'linear-gradient(90deg, #7C5CFF, #0E8FA3)',
  carga: 'linear-gradient(90deg, #5FE3F2, #8B7BFF)',
  desvanecer: 'linear-gradient(180deg, rgba(244,241,250,0) 0%, #F4F1FA 92%)',
  fondoClaro: 'radial-gradient(90% 45% at 90% 0%, #E6DEFF 0%, rgba(230,222,255,0) 70%)',
  /** Brillo turquesa de abajo de Inicio, sobre la caja de pregunta. */
  brilloTurquesa: 'radial-gradient(70% 100% at 0% 100%, #DDF3F7 0%, rgba(221,243,247,0) 70%)',
  /** Brillo lavanda de arriba a la derecha de Inicio. */
  brilloInicio: 'radial-gradient(90% 50% at 85% 0%, #E6DEFF 0%, rgba(230,222,255,0) 70%)',
  /** Fondo de las ilustraciones (tarjetas de modo, escenas del tour). */
  ilustracion: 'linear-gradient(160deg, #EFEBFF, #E2F5F7)',
  escenaTour:
    'radial-gradient(80% 70% at 50% 40%, #E3DAFF 0%, rgba(227,218,255,0) 75%), linear-gradient(170deg, #EFEBFF, #E2F5F7)',
  fondoOscuro:
    'radial-gradient(80% 50% at 50% 38%, #3A2C8F 0%, rgba(58,44,143,0) 70%), radial-gradient(60% 30% at 0% 100%, #0E5E6B 0%, rgba(14,94,107,0) 70%)',
};

type Degradados = typeof degradadosClaros;

const degradadosOscuros: Degradados = {
  ...degradadosClaros,
  progreso: 'linear-gradient(90deg, #6A50F0, #9C86FF)',
  desvanecer: 'linear-gradient(180deg, rgba(15,12,31,0) 0%, #0F0C1F 92%)',
  // "fondoClaro" es el brillo de arriba de las pantallas: en oscuro, un morado tenue.
  fondoClaro: 'radial-gradient(90% 45% at 90% 0%, #2A2160 0%, rgba(42,33,96,0) 70%)',
  brilloTurquesa: 'radial-gradient(70% 100% at 0% 100%, #12363E 0%, rgba(18,54,62,0) 70%)',
  brilloInicio: 'radial-gradient(90% 50% at 85% 0%, #2A2160 0%, rgba(42,33,96,0) 70%)',
  ilustracion: 'linear-gradient(160deg, #221C47, #12303A)',
  escenaTour:
    'radial-gradient(80% 70% at 50% 40%, #2E2470 0%, rgba(46,36,112,0) 75%), linear-gradient(170deg, #1E1940, #12303A)',
};

export type ModoTema = 'claro' | 'oscuro';

/** Copia profunda: cada pantalla recibe su propio objeto, que luego se modifica en su lugar. */
const copiar = <T,>(objeto: T): T => JSON.parse(JSON.stringify(objeto)) as T;

export const colors: Paleta = copiar(claro);
export const gradients: Degradados = copiar(degradadosClaros);

let modoActual: ModoTema = 'claro';

/** El tema que tienen ahora `colors` y `gradients`. */
export const temaActual = () => modoActual;

/** Copia `origen` dentro de `destino` sin cambiar los objetos anidados (siguen valiendo sus referencias). */
function pasar(destino: Record<string, unknown>, origen: Record<string, unknown>) {
  for (const [clave, valor] of Object.entries(origen)) {
    if (valor && typeof valor === 'object') pasar(destino[clave] as Record<string, unknown>, valor as Record<string, unknown>);
    else destino[clave] = valor;
  }
}

/** Cambia `colors` y `gradients`. Se usa desde `aplicarTema` (theme/tema.ts). */
export function cambiarPaleta(modo: ModoTema) {
  if (modo === modoActual) return false;
  modoActual = modo;
  pasar(colors, modo === 'oscuro' ? oscuro : claro);
  pasar(gradients, modo === 'oscuro' ? degradadosOscuros : degradadosClaros);
  return true;
}
