# Pruebas: clientes, versión mínima

Contrato: [docs/api/clientes.md](../../api/clientes.md).

## Unitarias (`src/clientes/esquemas.spec.ts`)

| Caso | Esperado |
|---|---|
| Persona con cédula válida y empresa con RUC, con espacios | Se aceptan recortados |
| Cédula con verificador incorrecto, persona con RUC, empresa con cédula, RUC de persona natural con cédula inválida, letras | 400 en `identificacion` |
| Nombre de una letra, sin letras o de más de 120; tipo desconocido; `tenantId` | Se rechazan |
| Filtro `q` | Opcional, recortado, hasta 80, sin parámetros de más |

## E2E (`test/clientes.e2e-spec.ts`)

| Caso | Esperado |
|---|---|
| Sin token | 401 en las 3 rutas |
| Token sin empresa | 403 `EMPRESA_NO_ELEGIDA` |
| Solo lectura | Lista (200); crear da 403 `SIN_PERMISO` y no crea nada |
| Validación | 400 `VALIDACION` con el campo: cédula inválida, persona con RUC, RUC con provincia inválida, nombre vacío, tipo desconocido, `tenantId` |
| Crear | 201 con nombre recortado y autor, sin `tenantId`; bitácora `cliente.crear` sin nombre ni cédula; la misma cédula otra vez: 409 `CLIENTE_EXISTENTE` en `identificacion` |
| Mismo RUC en dos empresas | Se puede: son dos clientes distintos |
| Listar y buscar | Orden por nombre; `q` por nombre y por comienzo de la cédula; parámetro de más: 400 |
| Aislamiento por API | B no lista el cliente de A y `GET /clients/:id` le da 404; id que no es uuid: 404 |
| RLS con el contexto de B | 0 clientes de A; actualizar uno de A afecta 0 filas; agregar uno en A es rechazado por la política; sin contexto, 0 clientes |
| Sin `GRANT DELETE` | Borrar clientes desde la API falla con `permission denied` |
