# Contrato de la API: estado del servidor (B21)

Dos rutas **públicas** (sin token ni empresa) para Docker, el monitor externo
y el despliegue. No usan el formato de error estándar: siempre responden el
mismo objeto, con el estado en `status`. Llevan `Cache-Control: no-store`.

| Ruta | Pregunta | Quién la usa |
|---|---|---|
| `GET /health/live` | ¿El proceso responde? | Docker (`healthcheck`), para reiniciar el contenedor si se cuelga |
| `GET /health/ready` | ¿Puede atender pedidos? | El monitor externo (cada 5 minutos, B25) y el despliegue, para no mandar tráfico antes de tiempo |

## GET /health/live

No consulta la base ni Redis: si la base se cae, reiniciar la API no la
arregla, así que `live` sigue en 200.

**200 OK**

```json
{ "status": "ok", "timestamp": "2026-12-05T21:30:00.000Z" }
```

## GET /health/ready

Consulta a la vez PostgreSQL (`SELECT 1` con Prisma) y Redis (`PING`), cada
uno con **2 segundos** como máximo.

**200 OK**: todo listo.

```json
{
  "status": "ok",
  "timestamp": "2026-12-05T21:30:00.000Z",
  "componentes": { "baseDatos": "ok", "redis": "ok" }
}
```

**503 Service Unavailable**: algún componente falló o no respondió a tiempo.

```json
{
  "status": "error",
  "timestamp": "2026-12-05T21:30:00.000Z",
  "componentes": { "baseDatos": "ok", "redis": "error" }
}
```

Cada componente es `ok`, `error` o `no_configurado`:
- `no_configurado` solo aplica a Redis sin `REDIS_URL`. **No cuenta como
  falla**: Redis es una caché opcional y sin ella la API usa la base.
- Con `REDIS_URL` definida y Redis caído, la respuesta es 503: en el servidor
  Redis tiene que estar.

**Nunca** van en la respuesta el mensaje del error, versiones, direcciones ni
credenciales. El detalle queda en el log del servidor
(`SaludService: PostgreSQL no está listo: ...`).

## Diferencias con el plan
- **Sin `@nestjs/terminus`**: dos consultas con tiempo máximo no justifican
  una dependencia nueva.
- **Nombres de componentes en la respuesta pública**: el plan proponía solo
  `ok` o `error` y el detalle con una clave interna. Se muestran `baseDatos` y
  `redis` (sin mensajes ni versiones) para que el monitor diga qué falló; el
  repositorio es público, así que los nombres no revelan nada nuevo.
- **Pendiente:** revisar el espacio en disco (lo menciona el plan) cuando el
  servidor guarde archivos de verdad (B15–B17).
