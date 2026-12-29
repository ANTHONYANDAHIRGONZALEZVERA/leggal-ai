# Pruebas: seguridad HTTP (B12)

> Contrato que se prueba: [`docs/api/seguridad-http.md`](../../api/seguridad-http.md).
> Cómo correr las pruebas: [`docs/pruebas/backend.md`](../backend.md).

Fecha: 2026-12-06 · Rama: `feat/B12-seguridad-http` · Responsable: Joel

## Resumen

| Tipo | Archivo | Casos | Resultado |
|---|---|---|---|
| Unitarias | `src/comun/seguridad/seguridad.spec.ts` | 21 | ✅ |
| E2E (PostgreSQL y Redis reales) | `test/seguridad-http.e2e-spec.ts` | 11 | ✅ |
| E2E | `test/avatar-notificaciones.e2e-spec.ts` (foto con `Cross-Origin-Resource-Policy: cross-origin`) | 1 comprobación nueva | ✅ |

Las e2e arman la app como `main.ts` (`configurarSeguridadHttp`) con su propio
entorno: el límite se cuenta en memoria, porque en Redis las demás suites
(todas desde `127.0.0.1`) sumarían a la misma cuenta. El almacén con Redis
real se prueba aparte con claves propias, que se borran al terminar.

## Unitarias

| Caso | Esperado |
|---|---|
| Orígenes en desarrollo | Acepta localhost, 127.0.0.1 y la red local (192.168, 10, 172.16–31); rechaza dominios ajenos, `192.168.11.5.malicioso.example`, `localhost.malicioso.example`, `172.32.x` y `null` |
| Orígenes en producción | Solo la lista; ni localhost, ni la red local, ni `app.leggal.ai.evil.io` |
| `CORS_ORIGENES` | Se separa por comas, sin espacios ni barra final; rechaza `*`, rutas, sin esquema y comodines; en producción solo `https://` |
| Límite y proxies | 300 y 0 por defecto; 0 peticiones o 9 proxies no arrancan |
| `AlmacenLimites` con Redis | Bloquea al pasar el límite y devuelve los segundos que faltan |
| Redis falla o no está | Cuenta en memoria, avisa en el log y el límite sigue activo |

## E2E

| Caso | Esperado |
|---|---|
| Cabeceras | CSP `default-src 'none'`, `nosniff`, `X-Frame-Options`, HSTS, `Referrer-Policy`, CORP `same-origin`; sin `X-Powered-By`, también en un 404 |
| Swagger en desarrollo | `/docs` responde con una CSP que permite `script-src 'self'` |
| CORS en desarrollo | La red local recibe `Access-Control-Allow-Origin` y `Retry-After` expuesto, sin credenciales; el preflight trae `Authorization`; un origen ajeno no recibe la cabecera; sin `Origin` funciona igual |
| CORS en producción | Solo `CORS_ORIGENES`; la red local, localhost y uno ajeno no reciben la cabecera |
| Límite global (5 por minuto) | Cinco rutas distintas suman; la sexta responde `429 DEMASIADOS_INTENTOS` con `Retry-After` entre 1 y 60; un 404 no cuenta |
| `/health/live` | Diez seguidas después del bloqueo: siempre 200 |
| Almacén con Redis real | Cuenta, bloquea la tercera con límite 2 y la clave vence sola (TTL ≤ 60 s) |
