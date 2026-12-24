# Pruebas: estado del servidor (B21)

> Contrato que se prueba: [`docs/api/salud.md`](../../api/salud.md).
> Cómo correr las pruebas: [`docs/pruebas/backend.md`](../backend.md).

Fecha: 2026-12-05 · Rama: `feat/B30-logout-otros` · Responsable: Joel

## Resumen

| Tipo | Archivo | Casos | Resultado |
|---|---|---|---|
| Unitarias | `src/salud/salud.service.spec.ts` | 6 | ✅ |
| E2E (PostgreSQL y Redis reales) | `test/salud.e2e-spec.ts` | 6 | ✅ |

Las fallas se simulan sobre los clientes de la app de prueba (no se apagan
los contenedores, que usan las otras suites en paralelo), salvo un caso que
levanta una app aparte con `REDIS_URL` apuntando a un puerto cerrado. El
tiempo máximo se inyecta en 300 ms (`ESPERA_SALUD_MS`) para no esperar 2 s.

## Casos

| Caso | Esperado |
|---|---|
| `live` | 200 sin token, solo `status` y `timestamp`, `Cache-Control: no-store`; no consulta la base |
| `ready` con todo arriba | 200, `baseDatos: ok`, `redis: ok` |
| Sin `REDIS_URL` (unitaria) | 200, `redis: no_configurado` |
| Redis no responde al `PING` | 503, `redis: error`; `live` sigue en 200; el mensaje no aparece |
| La consulta a la base falla | 503, `baseDatos: error`; ni "password" ni el usuario aparecen en la respuesta |
| La base se cuelga | 503 antes de 2 s: el monitor no queda colgado |
| Redis real en un puerto cerrado | 503 con `redis: error` |
