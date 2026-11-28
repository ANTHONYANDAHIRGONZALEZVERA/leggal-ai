# Espacios de trabajo: borrador del frontend (B45)

> **Propuesta, no contrato.** La escribió el frontend (F38: "Elige tu espacio",
> "Más" y "Mis empresas") para avanzar con la API simulada
> (`frontend/src/services/api/mock.ts`) mientras llega el contrato de Joel.
> Cuando B45 exista, su contrato manda: se ajusta la app y se borra este archivo.

Formato de error: el de [`auth.md`](auth.md#formato-de-error-estándar).

## Qué usa la app
- **La lista de espacios sale de `GET /auth/me`** (B11, ya en el contrato):
  `empresas` con `id`, `nombre`, `tipo`, `rol` y `estadoMembresia`, y
  `empresaActivaId` (= `tid`).
  - "Elige tu espacio" muestra solo las membresías **`activa`**.
  - "Mis empresas" muestra también las **`en_espera`** (solicitud pendiente).
  - El plan nombra además `GET /me/tenants`. Si `/auth/me` ya trae lo mismo, la
    app no lo necesita; si lo haces, que devuelva la misma forma de `empresas`.
- **El modo del onboarding se refleja en esa lista.** En modo Personal la
  persona solo tiene su espacio personal (`tipo: "personal"`); en modo Empresa,
  sus empresas y el personal si lo creó.

## `POST /auth/switch-tenant` (privada)
Ruta del plan (B45) y de [`auth.md`](auth.md). Cuerpo: `{ "empresaId": "..." }`.

- **200** → la misma respuesta de sesión que login y refresh
  (`tokenAcceso`, `tokenRefresco`, `venceEn`, `usuario`). El `tid` del token
  nuevo es esa empresa.
  - **Misma sesión (`sid`)**, con un refresco nuevo; el anterior deja de servir.
  - Al renovar después, el `tid` se mantiene.
- **400** `VALIDACION` con `campos.empresaId` si falta.
- **403** `SIN_ACCESO_EMPRESA` si no tiene una membresía **activa** en esa
  empresa: es ajena, la solicitud sigue pendiente o lo quitaron. *(Código
  nuevo, propuesta. La app muestra "Ya no tienes acceso a ese espacio. Elige
  otro.")*
- **401** si el token no sirve, como el resto de rutas privadas.

## Qué hace la app al cambiar
1. Guarda los tokens nuevos.
2. Vacía la caché de todo lo demás: cada dato era de la empresa anterior.
3. Espera a que `GET /auth/me` traiga la empresa nueva y recién ahí vuelve al
   Inicio. Así no se ve ni un instante la empresa anterior.

Por eso **todas las rutas con datos de empresa deben filtrar por el `tid` del
token** (RLS, B36): la app confía en que, con el token nuevo, el servidor ya
responde con la otra empresa.

## API simulada
La cuenta `demo@leggal.ai` tiene cuatro espacios para probarlo:

| Espacio | Rol | Estado |
|---|---|---|
| ACCONS S.A.S. | Administrador | activa |
| Bufete Andrade & Asociados | Abogado/a | activa |
| Espacio personal | — | activa |
| Notaría Primera de Quito | Asistente legal | en espera |

## Para Joel: qué falta en el backend
1. **B45**: `POST /auth/switch-tenant` como arriba, y `GET /me/tenants` si lo
   mantienes.
2. Confirmar el código `SIN_ACCESO_EMPRESA` (403) o decirme cuál usar.
3. Más adelante (sin pantalla todavía): salir de una empresa, elegir la
   empresa predeterminada al entrar, y unirse o crear otra empresa desde la
   app ya dentro (hoy solo se puede en el onboarding).
