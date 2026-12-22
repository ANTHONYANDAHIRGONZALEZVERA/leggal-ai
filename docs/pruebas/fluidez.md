# Fluidez pantalla por pantalla

Registro de la revisión de fluidez (animaciones, transiciones y esperas)
pensando en celulares de gama baja. El método está en la skill
`.claude/skills/revisar-fluidez/SKILL.md`.

## Hecho para toda la app
- **Transiciones nativas configuradas** (las hace el sistema, sin costo de
  JavaScript):
  - Entre grupos (entrar a la app, cerrar sesión, onboarding): fundido.
  - Dentro del acceso (Crear cuenta, ¿Olvidaste tu contraseña?) y pantallas
    que se abren encima (Elige tu espacio, Mis empresas): deslizamiento lateral
    `ios_from_right`.
- **Esferas y ondas (Skia) se dibujan al terminar la transición**, con un
  fundido de 300 ms dentro del propio dibujo (`DespuesDeTransicion` le pasa la
  opacidad al `<Group>` del Canvas). Así la transición no compite con lo más
  pesado. Nunca una vista con opacidad 0 alrededor del Canvas: en Android la
  esfera a veces quedaba en blanco.
- **Lo que queda detrás no se anima** (`useEnPausa`): en un Stack las
  pantallas de atrás siguen montadas. Esfera, Ondas y Anillo se quedan quietos
  solos cuando su pantalla no está al frente y siguen donde iban al volver.

- **"Animaciones reducidas" de Ajustes** (1 dic 2026): todas las animaciones
  preguntan a `useMovimientoReducido()` (lo que pide el sistema **o** el ajuste
  de este teléfono), no a `useReducedMotion` de Reanimated. Con el ajuste
  prendido, en un celular muy lento se puede apagar todo el movimiento.

- **Lentitud general** (21 dic 2026): Anthony y otras personas sintieron los
  botones y los cambios de pantalla lentos. Se encontró:
  1. Siempre se probó en Expo Go en modo desarrollo, que es más lento. Para
     medir: `npm run rapido` (JavaScript de producción) y cerrar y abrir Expo Go.
     La primera vez arma toda la app (67 s medidos) y Expo Go corta a los 60 s
     sin respuesta: esperar a que la terminal diga "Android Bundled" y volver a
     abrir. Por eso el comando no lleva `-c`, que borraría lo ya armado: un
     arranque nuevo con caché tarda 12 s.
  2. Cada ícono era un lienzo de Skia, una superficie gráfica aparte en
     Android. Solo de íconos: Inicio 31, Más 25, Ayuda 11, Revisión de IA 10,
     Chat 9, Administrar empresa y Solicitudes 8. Ahora son SVG
     (`react-native-svg`): 0 lienzos.
  3. La API simulada esperaba 600 ms por petición: ahora 150 ms.
  4. `Aparecer` tardaba 600 ms más su retraso: ahora 250 ms y máximo 100 ms de
     retraso.

  Falta medir en el teléfono, antes y después. Sigue pendiente la escena de
  Inicio (dos esferas, anillo, ondas y tres filas moviéndose a la vez).

## Pantallas
| Pantalla | Fecha | Estado | Qué se hizo | Pendiente |
|---|---|---|---|---|
| Splash | 28 nov 2026 | Revisada | Espera de Comenzar de 2,7 s a 0,7 s; logo y botón aparecen antes; fundido al login | Medir FPS de las esferas en gama baja |
| Splash → Bienvenido de nuevo | 28 nov 2026 | Revisada | Fundido; la esfera y las ondas del login se dibujan al terminar el fundido | Sentirlo en el teléfono |
| Bienvenido de nuevo → ¿Olvidaste tu contraseña? | 28 nov 2026 | Revisada | Deslizamiento lateral; la escena del candado se dibuja al terminar | Sentirlo en el teléfono |
| Bienvenido de nuevo → Crear cuenta | 28 nov 2026 | Revisada | Deslizamiento lateral; esfera y ondas al terminar | Sentirlo en el teléfono |
| Iniciar sesión → Inicio | 28 nov 2026 | Revisada | Fundido de entrada a la app | Revisar el Inicio por dentro |
| Bienvenido de nuevo (por dentro) | — | Pendiente | | |
| Crear cuenta (por dentro) | — | Pendiente | | |
| ¿Olvidaste tu contraseña? (por dentro) | — | Pendiente | | |
| Onboarding 1/5 a 5/5 (transiciones) | 28 nov 2026 | Revisada | Deslizamiento lateral entre pasos (antes, la de Android por defecto) | Sentirlo en el teléfono |
| Onboarding: pasos de atrás | 28 nov 2026 | Revisada | En el 5/5 se animaban sin verse ~10 decoraciones de los pasos anteriores (esferas, aro del avatar, 7 dibujos del 3/5, ondas de Solicitud); ahora quedan quietas | Medir FPS en el 5/5 |
| Onboarding 1/5 ¿Cómo te llamamos? | 28 nov 2026 | Revisada | El aro del avatar se dibuja al terminar la transición y se pausa detrás | |
| Onboarding 3/5 ¿Cómo vas a trabajar? | 28 nov 2026 | Revisada | Líneas punteadas después de la transición y con pausa (reanudan sin salto). Las 4 esferas chicas del Colaborativo quietas (aprobado por Anthony). Elegir una tarjeta se veía trabado: borde, fondo y una sombra de 40 px cambiaban de golpe. 1er intento (transición de color) no sirvió: `Presionable` pisaba `transitionProperty` y el borde seguía saltando. Ahora la tarjeta nunca cambia de estilo: el aspecto de elegida es una capa fija y solo cambia su opacidad (180 ms); el check igual; las ilustraciones se crean una vez | Sentirlo en el teléfono |
| Onboarding 2/5, 4/5, 5/5 y Solicitud | 28 nov 2026 | Revisada | Sin esperas artificiales; entradas de 0 a 300 ms | |
| Entrar a la app (login o fin del onboarding) | 28 nov 2026 | Revisada | Antes el Inicio aparecía de golpe y a medio dibujar. Ahora una carga (insignia que respira y "Preparando tu espacio…") lo tapa mientras se arma detrás (transición, espacio activo, esferas) y se desvanece en 0,6 s mientras el contenido sube un poco. Una sola vez por entrada | Sentirlo en el teléfono |
| Cambiar de pestaña | 28 nov 2026 | Revisada | 1er intento (fundido de 180 ms al volver a cada pestaña) empeoró: el contenido se apagaba y prendía, eran los "espasmos". Se quitó: Android cambia de pestaña sin animación y así debe quedar. Inicio ya no se redibuja entero al cambiar: cada animación se pausa sola | Sentirlo en el teléfono |
| Esferas en blanco al entrar al Inicio | 28 nov 2026 | Revisada | A veces faltaban las dos esferas y las ondas (todo lo de Skia). Causa probable: el Canvas se creaba dentro de la vista del fundido, con opacidad 0, y en Android a veces no llegaba a dibujarse. Ahora el fundido va dentro del dibujo | Confirmar en el teléfono que no vuelve a pasar |
| Inicio (por dentro) y todas las esferas | 22 dic 2026 | Arreglada en el emulador | Emulador Android 14 de gama baja (2 núcleos, 2 GB), modo rápido, 10 s quieto en Inicio con `dumpsys gfxinfo`. Antes: ~41 cuadros/s y 41–50 % lentos; sin las dos esferas, ~60 y 3–11 %. Causa: cada esfera era un Canvas de Skia transparente que se repintaba en cada cuadro con 4 desenfoques en el hilo principal (cada repintado deja la línea "updateAndRelease() failed" en el registro). Con la forma fija ya no se repintaba (0 por segundo) y aun así seguía en ~41: un Canvas transparente en pantalla encarece cada cuadro aunque esté quieto. Arreglo (`components/esfera.tsx`): Skia pinta la esfera UNA vez fuera de pantalla (`drawAsImage`), se guarda en memoria (hasta 12) y se muestra como imagen común; la deformación se reemplazó por una "respiración" (estirarse y girar apenas) con transform, que hace la tarjeta gráfica. Después: quieta ~58 cuadros/s y 5 % lentos; con movimiento 53–56 y 9–15 %. Vale para Splash, login, registro, onboarding, Chat, Voz y el resto | Sentirlo en el teléfono; ver la Voz (la esfera que sigue la voz) |
| Tour (F32) | 28 nov 2026 | Revisada | Una sola esfera montada que se mueve entre diapositivas (transform), líneas del grafo con el fundido dentro del Canvas, lo demás CSS (transform u opacidad) | Sentirlo en el teléfono |
| Sin conexión / Algo salió mal / Confirmación (F26) | 28 nov 2026 | Revisada | Animaciones CSS que se pausan detrás; sin red las consultas esperan en vez de reintentar gastando batería | Sentirlo en el teléfono |
| Administración: empresa, miembros, solicitudes, permisos y "No tienes permiso" (F35-F40) | 29 nov 2026 | Revisada | Sin Skia nuevo (solo la esfera de "No tienes permiso", que ya se pausa). Entradas CSS cortas; listas con FlatList; la búsqueda filtra en el teléfono con `useDeferredValue` (sin una petición por letra); el interruptor solo anima color y transform, en vistas internas (el Presionable ya usa su transición); los 4xx no se reintentan | Sentirlo en el teléfono |
| Seguridad y Editar perfil | 30 nov 2026 | Revisada | Sin Skia ni animaciones en bucle; entradas CSS cortas; el @usuario se revisa con espera de 400 ms (no una petición por letra) | Sentirlo en el teléfono |
| Entrar sin empresa en el token | 30 nov 2026 | Revisada | El Inicio espera detrás de su pantalla de carga mientras se elige la empresa sola; nunca muestra una empresa en la que el servidor no la deja trabajar | Sentirlo en el teléfono |
| Ajustes, Privacidad, Términos y Ayuda | 1 dic 2026 | Revisada | Sin Skia ni bucles. Los interruptores guardan al tocar y cambian al instante (sin esperar al servidor). La barra de lectura de Términos sigue el scroll en el hilo de UI (valor compartido → `scaleX`, sin re-render). El "+" de Ayuda solo gira (transform) y la respuesta aparece sin animar su altura | Sentirlo en el teléfono |
| Casos y Clientes (listas, detalle, ficha y formularios) | 1 dic 2026 | Revisada | `FlatList` y `SectionList` virtualizadas; tarjetas sin sombras ni animaciones por fila; búsqueda en el teléfono con `useDeferredValue`; a lo sumo un ícono (Skia) por fila. El aro del responsable elegido cambiaba de golpe: ahora es una capa fija que solo cambia su opacidad | Medir FPS al deslizar una lista larga |
| Docs, Agenda, Búsqueda y Chat IA | 2 dic 2026 | Revisada | Sin Skia nuevo ni bucles. Listas virtualizadas (documentos en lista y cuadrícula, agenda del día, chat, historial); a lo sumo un ícono (Skia) por fila; la insignia PDF/DOCX/JPG es texto, no ícono. La búsqueda pide al servidor cuando deja de escribir 300 ms (una petición por palabra, no por letra) y deja los resultados anteriores mientras llega la nueva. Chat: la pregunta aparece al instante (optimista) y las burbujas no se animan una por una. El día elegido de la Agenda cambiaba su fondo de golpe: ahora es una capa fija que solo cambia su opacidad. Chat importaba una constante de la pantalla de Inicio y con ella cargaba toda esa pantalla (Skia incluido); ahora la constante vive en `features/asistente` | Medir FPS al deslizar Docs en cuadrícula y la búsqueda con muchos resultados (hasta 40 filas con ícono) |
| Estado vacío de Casos, Agenda y Docs | 2 dic 2026 | Revisada | Ilustraciones de línea (carpeta vacía y lupa; calendario y reloj; hojas y subir) hecha con ~15 trazos vectoriales en un solo Canvas de Skia: sin imagen, sin Lottie ni librería nueva. Estática (no gasta cuadros) y se dibuja al terminar la transición, con el fundido dentro del Canvas | Verla en el teléfono |
| Agenda con muchas actividades | 2 dic 2026 | Revisada | Antes, cada toque de día recorría toda la lista y pintar los 7 puntos de la semana la recorría 7 veces (creando fechas en cada vuelta). Ahora se agrupa por día una sola vez por respuesta del servidor (`porDia` + `useMemo`) y cada día es una búsqueda en el mapa. Solo hay una ilustración a la vez (la del día elegido). Pendiente del backend: pedir solo la semana visible (propuesta en el borrador de API) | Sentirlo en el teléfono con muchas actividades |
| Docs: filtros y vista | 2 dic 2026 | Revisada | Los chips pasaban por debajo de los botones Lista/Cuadrícula. Ahora esos botones van junto a la búsqueda y los chips tienen todo el ancho. Íconos de cuadrícula y lista (antes carpeta y documento). El botón elegido es una capa fija que solo cambia su opacidad | Verlo en el teléfono |
| Cambiar de pestaña: parpadeo de íconos y esferas | 10 dic 2026 | Revisada | Al cambiar de pestaña, los íconos, ilustraciones y esferas (todo lo de Skia) quedaban vacíos unos milisegundos. Causa: en Android cada Canvas de Skia se dibuja en un `TextureView`; al ocultar una pestaña Android destruye esa superficie y al volver la crea de nuevo, y hasta que Skia redibuja no hay nada. No es una actualización: Skia está en 2.14.0 desde el 16 nov. Arreglo en lo que no se mueve por dentro (íconos, ilustraciones de estado vacío, aro del avatar): `androidWarmup`, que pinta una copia del dibujo detrás mientras la superficie nueva se prepara. En las esferas y ondas no se puede (se mueven: la copia quedaría como fantasma) | Confirmar en el teléfono; decidir qué hacer con las esferas del Inicio |
| Asistente de IA: Chat, Redactar escrito y Análisis de documento | 15 dic 2026 | Revisada | Sin Skia nuevo ni bucles. "Generando…" son 3 líneas que solo laten en opacidad (animación CSS, quietas con "reducir movimiento"). El historial se escribe en un archivo solo cuando llega una respuesta o se termina de editar (no por letra). Las respuestas de la IA esperan hasta 75 s y nunca se reintentan solas (gastan cuota y batería). Textos largos (documento de hasta 50 000 caracteres) en un `TextInput` sin animar su altura. Las pantallas no importan de otras rutas: `fechaAgendable` vive en `features/asistente` | Sentir en el teléfono pegar un documento largo y deslizar un borrador largo |
| Asistente: Chat (rediseño) y Consulta por voz | 15 dic 2026 | Revisada | Chat: la marca de agua es texto (sin Skia) y la esfera de la cabecera está quieta (se ve todo el rato y no vale lo que cuesta animarla). Voz: el medidor del micrófono se lee 10 veces por segundo y va directo a un valor compartido: las 25 barras, la esfera y el aro laten en el hilo de UI sin volver a dibujar la pantalla. Las barras se quedan quietas cuando no escuchan ni hablan, en otra pantalla y con "reducir movimiento". Las auras del pie son las `Ondas` de siempre (imagen fija que se desliza con translateX) | Sentir en un celular de gama baja hablar un minuto entero y medir FPS de UI |
| Consulta por voz: depuración | 15 dic 2026 | Revisada | La esfera se achica en pantallas bajas o angostas (hasta 26 % del alto y 56 % del ancho) para que los botones no se salgan. Con "reducir movimiento" la esfera y el aro ya no laten (las barras muestran la voz). En segundo plano se suelta el micrófono y se calla la respuesta. La esfera sigue siendo lo más caro: contorno y reflejo se recalculan en cada cuadro, con 4 sombras y un desenfoque. Es la misma del Inicio y ya se pausa sola cuando no se ve | Medido: UI 45 y JS 58 en el celular de Anthony |
| Consulta por voz: esfera quieta al escuchar | 15 dic 2026 | Revisada | Con UI en 45 FPS, mientras escucha la esfera ya no se deforma ni flota (`pausada`): solo crece con la voz escalando la vista ya dibujada (hasta 12 %), como en ChatGPT. Al pensar y responder vuelve a moverse sin salto (`bucleDesde`) | Medido: UI 58 escuchando (antes 45) y 50 respondiendo |
| Consulta por voz: esfera quieta al responder | 15 dic 2026 | Revisada | Al responder la UI quedó en 50 FPS: la esfera también queda quieta y late con la voz de la IA. Solo se deforma al prepararse, pensar y en Listo | Volver a medir UI respondiendo |
| Íconos: cambio de ícono en el mismo lugar | 16 dic 2026 | Revisada | En la voz, al pasar de pausa a micrófono, en Android quedaba el trazo anterior debajo del nuevo (se veían superpuestos). `Icono` ahora usa un lienzo nuevo por ícono (`key={nombre}`); también cubre el ojo de la contraseña. Jest no dibuja Skia: se verifica en el teléfono | Confirmar en el teléfono |
| Validación de la IA y Consumo de IA | 16 dic 2026 | Revisada | Sin Skia nuevo ni bucles; a lo sumo dos íconos por tarjeta. La bandeja es una `FlatList` y las tarjetas no se animan al entrar (el diseño las hacía subir una por una y llenar una barra de "confianza": se quitó, la IA del servidor no da ese número). El sello es texto fijo, sin el golpe del diseño. Cambiar de pestaña (Pendientes, Aprobadas, Corregidas) no anima nada. Corregir y rechazar abren la hoja de siempre (`HojaInferior`, solo `translateY`). Las barras del consumo están quietas: el relleno es absoluto y sin hijos, así su ancho no mueve nada más. El consumo se guarda un minuto en caché | Sentir en el teléfono deslizar la bandeja y abrir Corregir con un escrito largo |
| Permiso "IA con mis documentos" (documento, hoja Analizar y chat) | 20 dic 2026 | Revisada | Sin animaciones ni Skia nuevo, salvo un ícono fijo en el aviso. Una sola consulta pequeña, compartida por las tres pantallas y guardada 30 s en caché | Ver en el teléfono que el aviso del chat no tape la caja de texto con el teclado abierto |
| Bitácora de auditoría | 21 dic 2026 | Revisada | `SectionList` con filas en `memo`, sin íconos ni avatares animados (el diseño hacía aparecer cada fila y giraba el avatar de la IA). Páginas de 30: la siguiente se pide a media pantalla del final una sola vez aunque la lista avise dos veces antes de redibujarse, y no insiste sola si falla. Deslizar para actualizar pide solo la primera página, no todas las leídas. Los filtros los aplica el servidor | Sentir en el teléfono bajar rápido por varias páginas |
