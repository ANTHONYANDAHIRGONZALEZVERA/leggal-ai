# Contrato de la API: seguridad HTTP (B12)

Reglas que aplican a **todas** las rutas. Se configuran en
`src/comun/seguridad/seguridad-http.ts` (helmet, CORS y proxy) y
`src/comun/limite/` (límite global).

## Cabeceras de seguridad (helmet)

En toda respuesta de la API, también en los errores:

| Cabecera | Valor | Para qué |
|---|---|---|
| `Content-Security-Policy` | `default-src 'none';frame-ancestors 'none'` | La API solo responde JSON: nada se puede cargar ni ejecutar desde una respuesta |
| `X-Content-Type-Options` | `nosniff` | El navegador no adivina el tipo de una respuesta |
| `X-Frame-Options` | `SAMEORIGIN` | Ninguna página ajena la mete en un iframe |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` | Solo HTTPS (el navegador la ignora en `http://` local) |
| `Referrer-Policy` | `no-referrer` | |
| `Cross-Origin-Resource-Policy` | `same-origin` | Salvo las fotos (abajo) |
| `X-Powered-By` | **No se envía** | No revela que es Express |

Excepciones:
- **`/docs` (solo desarrollo):** la política por defecto de helmet, que deja a
  Swagger UI cargar sus scripts y estilos desde el mismo origen.
- **`GET /archivos/...`:** pone su propia CSP (igual de cerrada) y
  `Cross-Origin-Resource-Policy: cross-origin`, para que la foto se vea desde
  Expo web u otro origen ([usuarios.md](usuarios.md#fotourl)).

## CORS

Solo lo aplica el navegador (Expo web, un panel web). **Las apps de Android e
iOS y curl no envían `Origin` y no se ven afectadas.**

| Entorno | Orígenes aceptados |
|---|---|
| Desarrollo y pruebas | Los de `CORS_ORIGENES`, más `localhost`, `127.0.0.1` y las IP de la red local (`192.168.x.x`, `10.x.x.x`, `172.16–31.x.x`) en cualquier puerto. Así Expo web funciona aunque cambie la IP de la PC. |
| Producción | **Solo** los de `CORS_ORIGENES`, todos `https://`. Sin la variable, ningún navegador puede llamar a la API. |

- Un origen no aceptado no recibe `Access-Control-Allow-Origin` y el navegador
  corta la respuesta. La API no responde un error: para la app nativa nada
  cambia.
- Métodos: `GET`, `POST`, `PATCH`, `PUT`, `DELETE`. Cabeceras: `Authorization`,
  `Content-Type`, `X-Dispositivo` y `X-Version-App`.
- Se expone `Retry-After`, para que la app web lea cuánto esperar en un 429.
- Sin credenciales (`credentials: false`): la API usa el token en
  `Authorization`, nunca cookies.
- El preflight se guarda 10 minutos (`Access-Control-Max-Age: 600`).

## Límite global de peticiones

Un piso contra abusos para toda la API: **300 peticiones por minuto y por IP**
por defecto (`LIMITE_PETICIONES_POR_MINUTO`), sumando todas las rutas.

- Al pasarlo: **`429 DEMASIADOS_INTENTOS`** con el formato de error estándar y
  `Retry-After` en segundos (lo que falta para que termine la ventana de un
  minuto). También van `X-RateLimit-Limit`, `X-RateLimit-Remaining` y
  `X-RateLimit-Reset`.
- Se cuenta en **Redis**, así varias instancias de la API comparten la
  cuenta. Si Redis no está configurado o falla, se cuenta en la memoria del
  proceso: el límite sigue activo.
- **Convive con los límites propios**, que son más estrictos y siguen igual:
  login, códigos por correo (B27/B28), canje de códigos de invitación (B39),
  consultas de @usuario (B33) y subida de foto. Una petición cuenta para los
  dos.
- **`GET /health/live` no cuenta**: Docker la consulta cada pocos segundos y
  un 429 reiniciaría un contenedor sano. `/health/ready` sí cuenta.
- Una ruta que no existe (404) no pasa por el límite.
- Las e2e lo suben a 1.000.000 (`test/entorno-pruebas.ts`): todas salen de
  `127.0.0.1`.

**Detrás de un proxy** (Caddy o Nginx en el VPS) hay que definir
`PROXIES_DE_CONFIANZA=1`. Si no, la IP de todas las peticiones sería la del
proxy y **todas las personas compartirían el mismo límite**.

Con muchas personas detrás de la misma IP (una oficina, la red móvil), 300 por
minuto puede quedar corto: se sube con la variable.

## Variables

| Variable | Por defecto | Notas |
|---|---|---|
| `CORS_ORIGENES` | — | Separados por coma: `https://app.leggal.ai,https://panel.leggal.ai`. Sin ruta ni comodines. En producción, solo `https://` (si no, no arranca). |
| `LIMITE_PETICIONES_POR_MINUTO` | `300` | Por IP, en toda la API. |
| `PROXIES_DE_CONFIANZA` | `0` | Cuántos proxies hay delante (0 a 5). |
