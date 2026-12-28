# Clientes, versión mínima (`/clients`)

Lo justo para separar el grafo de conocimiento por cliente
([grafos.md](grafos.md#por-cliente)): registrar un cliente del despacho,
listarlos y ver uno. Los casos, el responsable, los contactos, editar y
archivar quedan para la versión completa del módulo.

Pruebas: [docs/pruebas/backend/clientes.md](../pruebas/backend/clientes.md).

## Modelo

**`clientes`** (con `tenant_id`, RLS activado y forzado, ver [rls.md](rls.md))

| Campo | Qué es |
|---|---|
| `tipo` | `persona` o `empresa` |
| `nombre` | 2 a 120 caracteres, con al menos una letra |
| `identificacion` | Cédula (persona, 10 dígitos con su verificador) o RUC (empresa, 13 dígitos, mismas reglas que el RUC de la empresa). **Única por empresa**: la misma persona puede ser cliente de dos despachos |
| `creadoPorId` | Quién lo registró. `null` si se borra la cuenta |

La API no puede borrar clientes (sin `GRANT DELETE`). Un cliente con nodos en
el grafo tampoco se puede borrar directamente en la base: la llave
`(tenant_id, cliente_id)` de `nodos_grafo` lo impide (`ON DELETE NO
ACTION`). Borrar la empresa sí borra sus clientes y su grafo.

## Contrato

Todas las rutas piden `Authorization: Bearer <tokenAcceso con empresa elegida>`.
Permiso del módulo **Clientes**: `ver` para leer y `editar` para crear
(Administrador, Abogado y Asistente legal editan; Contador y Solo lectura ven).

```jsonc
// Cliente
{
  "id": "uuid", "tipo": "persona", "nombre": "María Pérez Ruiz",
  "identificacion": "1710034065",
  "creadoPor": { "id": "uuid", "nombre": "Ana Abogada" } | null,
  "creadoEn": "2026-12-28T10:00:00.000Z"
}
```

### GET /clients

Query opcional `q` (hasta 80): busca en el nombre (sin distinguir mayúsculas)
o por el comienzo de la identificación. Ordenados por nombre, hasta 200.

**200** `{ "clientes": [Cliente, …] }`

### GET /clients/:id

**200** `{ "cliente": Cliente }`. **404** `NO_ENCONTRADO` si no existe o es de
otra empresa (también con un id que no es uuid).

### POST /clients

```json
{ "tipo": "persona", "nombre": "María Pérez Ruiz", "identificacion": "1710034065" }
```

Cuerpo estricto (un campo de más, también `tenantId`, responde 400).

**201** `{ "cliente": Cliente }`

### Errores

| Estado | `codigo` | Cuándo |
|---|---|---|
| 400 | `VALIDACION` | Nombre, tipo, cédula o RUC no válidos, o campos de más. `campos` dice cuál |
| 401 / 403 | Los de siempre | Sin token, sin empresa (`EMPRESA_NO_ELEGIDA`), membresía inactiva o sin permiso (`SIN_PERMISO`) |
| 404 | `NO_ENCONTRADO` | `GET /clients/:id` de otra empresa o inexistente |
| 409 | `CLIENTE_EXISTENTE` | Esa cédula o RUC ya es cliente de la empresa. `campos.identificacion` |

## Bitácora

`cliente.crear` (entidad `cliente`), con `detalle.tipo` solamente: **nunca**
el nombre ni la identificación. Ver [auditoria.md](auditoria.md).
