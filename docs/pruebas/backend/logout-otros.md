# Pruebas: cerrar sesión en otros dispositivos (B30)

> Contrato que se prueba:
> [`docs/api/auth.md`](../../api/auth.md#post-authlogout-others-b30).
> Cómo correr las pruebas: [`docs/pruebas/backend.md`](../backend.md).

Fecha: 2026-12-05 · Rama: `feat/B30-logout-otros` · Responsable: Joel

## Resumen

| Tipo | Archivo | Casos | Resultado |
|---|---|---|---|
| Unitarias | `src/notificaciones/tokens-push.spec.ts` | 3 | ✅ |
| E2E (PostgreSQL real) | `test/logout-otros.e2e-spec.ts` | 9 | ✅ |

Las e2e usan correos `@pruebas-b30.leggal.test`; al terminar se borran las
empresas, la bitácora y las personas (sesiones y tokens push en cascada).

## Unitarias

`desactivarTokensPush`: todos los tokens de la persona, los de una sesión
(`logout`) y todos menos los de una sesión (`logout-others`), siempre con el
`usuarioId` en el filtro.

## E2E

| Caso | Esperado |
|---|---|
| Sin sesión | `401 NO_AUTENTICADO` |
| Tres sesiones (registro y dos logins) | `200 { sesionesCerradas: 2 }`; la actual sigue con `/auth/me` y refresh; las otras responden `401 SESION_REVOCADA` en `/auth/me` y en refresh |
| Carrera con el refresh de otro teléfono (20 veces, las dos peticiones a la vez) | Siempre `200 { sesionesCerradas: 1 }`, y lo último que tenga el otro teléfono (el par nuevo si alcanzó a renovar) responde `401 SESION_REVOCADA` en `/auth/me` y en refresh. Sin el candado por persona fallaba ~1 de cada 5 veces (revisión de Anthony en la #48) |
| Repetirlo | `200 { sesionesCerradas: 0 }` |
| Una sesión renovada dos veces y otra vencida | Cuenta 1: la renovada una sola vez, la vencida no |
| Tokens push | El de la sesión actual sigue activo; el de la otra queda inactivo |
| Bitácora | `auth.cerrar_otras_sesiones` sin empresa, con `sesionesCerradas` |
| Una sesión ya cerrada | `401 SESION_REVOCADA`: no puede cerrar a las demás |
| Aislamiento | No toca las sesiones de otra persona (de otra empresa); la actual conserva su empresa activa |
