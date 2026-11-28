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
| Onboarding 1/5 a 5/5 | — | Pendiente | | |
| Inicio | — | Pendiente | | |
