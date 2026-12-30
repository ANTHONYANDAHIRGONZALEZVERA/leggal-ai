# Bandeja de notificaciones: borrador del frontend

> **Propuesta, no contrato.** La escribió el frontend para la pantalla
> "Notificaciones" (diseño Notificaciones) y el número de la campana del
> Inicio. Ya la usa la API simulada
> (`frontend/src/services/api/mock-notificaciones.ts`). Cuando Joel escriba el
> contrato, manda el contrato: se ajusta la app y se borra este archivo.

Hoy el backend ya **envía** avisos push (`notificaciones.service.ts`,
`avisar`/`avisarSinEsperar`) pero no los **guarda**: si la persona no tenía
el permiso, o borró el aviso del teléfono, lo pierde. La bandeja es la lista
de esos mismos avisos dentro de la app, con leídos y sin leer.

## Rutas

Privadas (`Authorization: Bearer <tokenAcceso>`), con el formato de error de
[`auth.md`](auth.md#formato-de-error-estándar). La empresa sale del `tid` del
JWT y la persona del `sub`; **nunca** de la consulta ni del cuerpo. Basta con
ser miembro activo de la empresa: no depende de ningún módulo de permisos.

| Ruta | Respuesta | Para qué |
|---|---|---|
| `GET /notifications?tipos=&limite=&cursor=` | 200 `PaginaAvisos` | La bandeja, de lo más nuevo a lo más viejo |
| `GET /notifications/unread-count` | 200 `{ noLeidas }` | El número de la campana del Inicio |
| `POST /notifications/:id/read` | 204 | Al tocar un aviso. Idempotente |
| `POST /notifications/read-all` | 204 | "Marcar todo como leído" (solo en la empresa del token) |

Errores:
- 403 `EMPRESA_NO_ELEGIDA` si el token no trae `tid`; 403 `SIN_ACCESO_EMPRESA`
  si la membresía no está activa.
- 404 `NO_ENCONTRADO` si el aviso no existe **o es de otra persona u otra
  empresa** (no revelar que existe).
- 400 `VALIDACION` con `campos` para parámetros malos o desconocidos
  (`tenantId` incluido).

### Parámetros de `GET /notifications`
| Parámetro | Regla |
|---|---|
| `tipos` | Opcional. Lista separada por comas (`plazo,audiencia`), cada uno `^[a-z_]+$`. Sin él, todos |
| `limite` | Opcional, entero de 1 a 100. Por defecto 30 (la app pide 30) |
| `cursor` | Opcional y opaco para la app: el `siguiente` de la página anterior |

Orden: `creado_en` descendente y, a igual fecha, `id` descendente (paginación
por cursor estable, igual que `GET /audit`).

## Tipos

```ts
Aviso = {
  id: string,
  tipo: 'plazo' | 'audiencia' | 'ia' | 'solicitud_nueva' | 'solicitud_respuesta' | 'asignacion' | string,
  titulo: string,          // "Plazo próximo a vencer"
  cuerpo: string,          // "Contestar la demanda · Proceso 0142"
  enlace: { tipo: 'actividad' | 'documento' | 'caso' | 'cliente' | 'solicitudes' | 'revision', id: string | null } | null,
  leida: boolean,
  creadoEn: string,        // ISO 8601
}
PaginaAvisos = { avisos: Aviso[], siguiente: string | null, noLeidas: number }
```

- `noLeidas` cuenta **todas** las sin leer de la persona en esa empresa, sin
  aplicar `tipos`. Así la campana queda al día con la misma petición.
- Un `tipo` que la app no conoce igual se muestra (con una campana). Uno nuevo
  no rompe nada.
- `enlace` lleva solo tipo e id, como el `data` del push: el detalle se pide
  con la sesión, y si ya no tiene permiso verá "No tienes permiso".
- Los textos llegan en español (como los demás del servidor).

## Pestañas de la app

| Pestaña | `tipos` que envía |
|---|---|
| Todas | (ninguno) |
| Plazos | `plazo,audiencia` |
| Equipo | `solicitud_nueva,solicitud_respuesta,asignacion` |

## Cuándo se crea un aviso

Donde hoy se llama a `avisar`, guardar también la fila, **en la misma
empresa** del evento. Si el push falla, el aviso igual queda en la bandeja.

| Evento | Para quién | `tipo` | `enlace` |
|---|---|---|---|
| Solicitud aprobada (B40, ya se envía push) | Quien pidió unirse | `solicitud_respuesta` | `null` |
| Nueva solicitud (B39) | Quienes pueden aprobar | `solicitud_nueva` | `{ tipo: 'solicitudes', id: null }` |
| Plazo o audiencia por vencer (recordatorios de la actividad) | Responsable | `plazo` / `audiencia` | `{ tipo: 'actividad', id }` |
| Te asignaron una actividad | El nuevo responsable | `asignacion` | `{ tipo: 'actividad', id }` |
| La IA terminó un análisis | Quien lo pidió | `ia` | `{ tipo: 'revision', id: null }` |

Una solicitud **rechazada** solo va por push: la persona no es miembro de
esa empresa y no tendría bandeja ahí.

Regla del push que se mantiene: nada sensible en `titulo` ni `cuerpo` del
**push** (se ve con el teléfono bloqueado). En la bandeja, que se abre con
la sesión, el `cuerpo` puede nombrar la actividad o el documento.

Sugerencia: agregar `avisoId` al `data` del push. Al tocarlo, la app abriría
el enlace y lo marcaría como leído.

## Tabla sugerida `notificaciones` (lleva `tenant_id`)

| Columna | Tipo |
|---|---|
| `id` | uuid |
| `tenant_id` | uuid, obligatorio |
| `usuario_id` | uuid, obligatorio |
| `tipo` | varchar(40) |
| `titulo` | varchar(120) |
| `cuerpo` | varchar(300) |
| `enlace_tipo`, `enlace_id` | varchar, nulos |
| `leida_en` | timestamptz, nulo = sin leer |
| `creado_en` | timestamptz |

- Índice `(tenant_id, usuario_id, creado_en desc, id desc)` para la lista, y
  uno parcial `(tenant_id, usuario_id) where leida_en is null` para contar.
- Llave compuesta hacia la membresía `(tenant_id, usuario_id)`, para que
  PostgreSQL rechace un aviso de una persona que no es de esa empresa.
- **RLS (B36)**: entra en la lista de tablas protegidas, con la política
  `tenant_id = tid and usuario_id = sub`. Actualizar `docs/api/rls.md` y la
  tabla de CLAUDE.md.
- Al quitar a alguien de la empresa, borrar sus avisos ahí. Guardar 90 días.

## Pruebas e2e que pide la regla multiempresa

1. Otra empresa no ve ni cuenta los avisos de la primera (lista vacía y `noLeidas: 0`).
2. En la misma empresa, otra persona no ve mis avisos.
3. `POST /notifications/:id/read` con el id de otra persona o empresa → 404,
   y el aviso sigue sin leer.
4. `read-all` solo toca la empresa del token: en la otra siguen sin leer.
5. `?tenantId=` → 400 `VALIDACION`.

La API simulada ya cumple las cinco (`frontend/src/features/notificaciones/__tests__/bandeja-test.tsx`).
