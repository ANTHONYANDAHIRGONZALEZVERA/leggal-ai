---
name: revisar-fluidez
description: Revisa y mejora la fluidez de Leggal AI pantalla por pantalla (animaciones, transiciones entre pantallas, esperas y procesos) pensando en celulares de gama baja. Úsala siempre que Anthony pida optimizar, que algo "se ve tosco", "lagueado", "trabado", "no fluido", "lento", que mejoremos animaciones o el paso de una pantalla a otra, o que sigamos la revisión de fluidez con la siguiente pantalla, aunque no diga "skill" ni "fluidez".
---

# Revisar fluidez (Leggal AI)

La app tiene que ir fluida en **celulares baratos y viejos**, no solo en el de
Anthony. Cada pantalla se revisa con el mismo método, se mide en el teléfono
y queda anotada en `docs/pruebas/fluidez.md`, para no revisar dos veces lo mismo
ni olvidar lo pendiente.

Stack: Expo SDK 58, Expo Router (Stack nativo y NativeTabs), Reanimated 4
(animaciones CSS y valores compartidos), Skia (esferas y ondas), Gesture
Handler 3. Para decisiones de animación sigue también el skill
`expo:expo-animation`.

## Método, una pantalla a la vez

1. **Mira el registro** (`docs/pruebas/fluidez.md`): qué pantallas ya se
   revisaron y cuál sigue. Si Anthony nombra una, empieza por esa.
2. **Lee la pantalla y lo que usa**: la ruta en `frontend/src/app/`, su
   `_layout.tsx` (de ahí salen las transiciones) y los componentes animados.
3. **Recorre la lista de abajo** y anota cada hallazgo con su causa. No
   cambies algo que no puedas explicar.
4. **Arregla** de lo más barato a lo más caro. Si el arreglo cambia cómo se
   ve (no solo cómo corre), díselo a Anthony antes.
5. **Prueba y controla**: agrega o ajusta pruebas, rompe el arreglo a
   propósito y confirma que una prueba falla (regla del proyecto). Lo que Jest
   no puede probar (Skia, transiciones nativas) se dice claramente y se
   verifica en el teléfono.
6. **Mide en el teléfono** (abajo cómo) y pide a Anthony que lo sienta.
7. **Anota** en el registro: pantalla, fecha, qué se encontró, qué se hizo y
   qué falta.

## Lista de revisión

### Transiciones entre pantallas
Las hace el sistema (Stack nativo): no cuestan JavaScript y por eso son lo
mejor para gama baja. Nunca se rehacen en JS.
- **Ir y volver** dentro de un flujo (Crear cuenta, Olvidaste tu contraseña,
  pantallas que se abren encima): `animation: 'ios_from_right'`. La de Android
  por defecto cambia según la versión y en muchos celulares es un salto.
- **Cambio de "mundo"** (entrar a la app, cerrar sesión, pasar al onboarding,
  Splash → login): `animation: 'fade'`.
- **Pestañas**: sin ninguna animación propia, ni deslizamiento ni fundido.
  Se probó un fundido de 180 ms al volver y fue peor: el contenido se apagaba
  y prendía en cada cambio ("espasmos"). Al cambiar de pestaña lo único que
  debe pasar en JS es pausar o reanudar animaciones (`useEnPausa`), sin nada
  que cambie cómo se ve.
- **Entrar a la app** (login, fin del onboarding): nada aparece de golpe ni a
  medio dibujar. `CargaEntrada` tapa el Inicio mientras se arma detrás
  (transición terminada, datos del espacio, esferas) y se desvanece en 0,6 s
  mientras el contenido sube un poco. Una sola vez por entrada. Toda pantalla
  de "llegada" con datos y Skia sigue la misma idea.
- `animationDuration` solo funciona en iOS; en Android no se puede cambiar.

### Lo pesado espera a que termine la transición
Si la pantalla nueva dibuja Skia mientras se desliza, el celular hace las dos
cosas a la vez y la transición se traba. `Esfera` y `Ondas` ya usan
`DespuesDeTransicion` (`components/despues-de-transicion.tsx`): se dibujan
al terminar la transición. Todo componente pesado nuevo (Canvas de Skia,
listas largas, imágenes grandes) debe usarlo o justificar por qué no.

**Skia en Android: nunca un Canvas dentro de una vista con opacidad 0** (un
fundido de entrada, `entering`, una capa que empieza invisible). A veces el
Canvas no llega a dibujarse y queda en blanco hasta que algo lo obliga. El
fundido va dentro del dibujo: `DespuesDeTransicion` pasa `aparicion` y el
Canvas la usa en `<Group opacity={aparicion}>`.

### Animaciones
- **Pausar lo que no se ve**: en un Stack las pantallas de atrás siguen
  montadas (en el onboarding 5/5 siguen vivas la 1/5 a la 4/5) y las pestañas
  también. `Esfera`, `Ondas` y `Anillo` ya se pausan solas con `useEnPausa`
  (`components/use-en-pausa.ts`); toda animación infinita nueva debe usarlo y
  reanudar sin salto con `bucleDesde`.
- **En el hilo de UI**: valores compartidos con `.get()/.set()`, nunca
  `setState` por cuadro ni avisar a React en cada cuadro.
- **Solo `transform` y `opacity`**. El ancho solo en piezas absolutas sin hijos.
- **Selección (tarjetas, opciones)**: nada cambia de golpe. Lo elegido
  (borde, fondo, sombra, check) es una capa fija encima de la base y solo
  cambia su opacidad (150–200 ms); la tarjeta en sí nunca cambia de estilo.
  Ojo: `Presionable` pone su propio `transitionProperty: 'transform'` y pisa
  cualquier transición que se le pase en `style`; por eso nada de transiciones
  de color en él. Lo pesado que va dentro (ilustraciones Skia) se crea una sola
  vez (constante fuera del componente). Ejemplo: `components/tarjeta-modo.tsx`.
- **Esferas muy chicas** (< ~32 px): quietas (`pausada`); su movimiento no se
  ve y cuesta lo mismo que el de una grande.
- **Curvas con `cubicBezier()`** (tokens en `theme/tokens.ts`), nunca el texto
  `"cubic-bezier(...)"`: en Android rompe la pantalla.
- **Una animación CSS debe estar desde que la vista se monta**; agregada
  después (por ejemplo tras `onLayout`) en Android no arranca. Para eso,
  valores compartidos.
- **Funciones usadas dentro de un worklet**: con `'worklet'` y declaradas
  antes de usarse (el plugin las vuelve constantes).
- **Inercia (`withDecay`)** en puntos por segundo, con `velocityFactor` si el
  valor va en otra unidad, y el frenado por defecto (0.998).
- **"Reducir movimiento"**: la animación se apaga o se suaviza con
  `useMovimientoReducido()` (`components/use-movimiento-reducido.ts`), nunca
  `useReducedMotion` de Reanimated directo: así también respeta "Animaciones
  reducidas" de Ajustes.
- **`Icono` es SVG** (`react-native-svg`), nunca un Canvas de Skia: cada lienzo
  es una superficie aparte en Android (Inicio abría 31). Skia, solo para lo que
  se anima.
- **Skia y pestañas en Android: `androidWarmup` en todo Canvas estático.**
  Al ocultar una pestaña, Android destruye la superficie (`TextureView`) de
  cada Canvas y al volver la recrea: sin esto se ve vacío unos milisegundos
  (parpadeo). `androidWarmup` pinta una copia detrás mientras tanto. Nunca en
  un Canvas que se mueve por dentro (esferas, ondas): la copia queda como
  fantasma detrás. Una prueba (`skia-sin-parpadeo-test`) lo exige.

### Esperas y procesos
- **Ninguna espera artificial**: si una barra o un retraso no espera algo
  real, se acorta o se quita (el Splash esperaba 2,7 s sin cargar nada).
- **Entradas escalonadas cortas**: hasta ~100 ms entre bloques; nada
  importante (botones) debería aparecer después de ~0,6 s.
- **Datos antes de mostrar**: si al llegar a una pantalla se ve el estado
  anterior un instante (otra empresa, otro usuario), espera los datos nuevos
  antes de navegar.
- **Buscar sin una petición por letra**: si la lista ya está cargada, filtra
  en el teléfono con `useDeferredValue`, así el teclado no se frena (Miembros).
- **Listas con FlatList**, y con `extraData` si las filas dependen de un estado
  que no está en `data` (los sellos de Solicitudes). Sin eso, la fila no se
  vuelve a dibujar.
- **Interruptores y selecciones dentro de un `Presionable`**: el color o el
  transform se animan en una vista interna, porque el `Presionable` ya usa
  `transitionProperty` para su escala y pisaría la tuya.
- **Buscar en el servidor**: si la lista no está en el teléfono (búsqueda
  global), espera a que deje de escribir (`useConRetraso`, 300 ms) y usa
  `placeholderData: keepPreviousData` para no vaciar la pantalla entre
  palabras. Una prueba cuenta las peticiones.
- **Una ruta nunca importa de otra ruta** (`app/…`): arrastra la pantalla
  entera (Skia, hooks) al bundle de la otra. Las constantes compartidas van en
  `features/`.
- **Chat y listas que crecen**: lo enviado aparece al instante (optimista) y
  sin animación por fila.
- **No reintentar los 4xx** (sin permiso, no existe): darían lo mismo, y solo
  gastan datos y batería en un celular malo.

## Cómo medir en el teléfono
- En Expo Go: agitar el celular → **"Toggle performance monitor"**. Muestra
  **UI** (animaciones nativas y worklets) y **JS** (React) en cuadros por
  segundo. Pide a Anthony los números mientras usa la pantalla.
  - UI cerca de 60: bien. Si baja de ~50 durante una transición o animación,
    hay trabajo de más en el hilo de UI (casi siempre Skia).
  - JS bajo al navegar: algo se renderiza de más al montar.
- Expo Go corre en modo desarrollo y es más lento que la app publicada: si va
  fluido ahí, en la versión final irá mejor. Lo que se trabe en Expo Go igual
  se revisa.
- Para ver el Splash otra vez: cerrar sesión y recargar con `r`.

## Al terminar cada pantalla
Responde con el formato de siempre (tareas hechas y pendientes, qué estamos
haciendo, lo que se hizo) e incluye: qué se encontró y por qué pasaba, qué se
cambió, cómo probarlo en el teléfono y qué controles hicieron fallar las
pruebas. Deja el registro al día y sugiere la siguiente pantalla.
