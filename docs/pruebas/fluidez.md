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
  fundido de 300 ms (`DespuesDeTransicion`). Así la transición no compite con
  lo más pesado.
- **Lo que queda detrás no se anima** (`useEnPausa`): en un Stack las
  pantallas de atrás siguen montadas. Esfera, Ondas y Anillo se quedan quietos
  solos cuando su pantalla no está al frente y siguen donde iban al volver.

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
| Onboarding 3/5 ¿Cómo vas a trabajar? | 28 nov 2026 | Revisada | Líneas punteadas después de la transición y con pausa (reanudan sin salto). Las 4 esferas chicas del Colaborativo quietas (aprobado por Anthony). Elegir una tarjeta se veía trabado: borde, fondo y una sombra de 40 px cambiaban de golpe; ahora transición de 180 ms y la sombra en capa fija que solo cambia su opacidad; el check aparece con fundido | Sentirlo en el teléfono |
| Onboarding 2/5, 4/5, 5/5 y Solicitud | 28 nov 2026 | Revisada | Sin esperas artificiales; entradas de 0 a 300 ms | |
| Inicio | — | Pendiente | | |
