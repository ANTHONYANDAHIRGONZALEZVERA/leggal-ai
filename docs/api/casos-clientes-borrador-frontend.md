# Casos y Clientes: borrador del frontend

> **Propuesta, no contrato.** La escribió el frontend para las pantallas de
> Casos (lista, detalle, nuevo y editar) y Clientes (lista, ficha, nuevo y
> editar), y ya la usa la API simulada (`frontend/src/services/api/mock-trabajo.ts`).
> Hoy Prisma no tiene modelos `Caso` ni `Cliente`. Cuando Joel escriba el
> contrato, ese manda: se ajusta la app y se borra este archivo.

Todas las rutas son de la empresa del token (`tid`) y pasan por el guard de
[`permisos.md`](permisos.md): módulo `casos` o `clientes`, **ver** para leer y
**editar** para crear o cambiar. Errores: `403 EMPRESA_NO_ELEGIDA`,
`SIN_ACCESO_EMPRESA` o `SIN_PERMISO` como en el resto; `404 NO_ENCONTRADO` si
el id no es de esa empresa (no se revela si existe en otra).

## Casos

### Tipos
```ts
EstadoCaso = 'en_tramite' | 'pendiente' | 'cerrado'
PersonaRef = { id: string; nombre: string }
CasoResumen = {
  id, numero: "0142",            // interno de la empresa, correlativo y con ceros
  titulo, materia,               // materias del onboarding (laboral, civil, …)
  estado, cliente: PersonaRef | null, responsable: PersonaRef,
  proximoPlazo: { titulo, fecha } | null,   // sale de la agenda: ver docs-agenda-asistente-borrador-frontend.md
  actualizadoEn
}
Caso = CasoResumen & { numeroJudicial: string | null, descripcion: string | null, creadoEn, eventos: EventoCaso[] }
EventoCaso = { id, tipo: 'creado'|'estado'|'plazo'|'audiencia'|'documento'|'nota', titulo, detalle | null, fecha, autor | null }
```
`responsable.id` es el **id del usuario** (no el de la membresía).

### Rutas
| Ruta | Permiso | Respuesta |
|---|---|---|
| `GET /cases` | casos: ver | `{ casos: CasoResumen[] }` (la app busca, filtra y ordena en el teléfono) |
| `GET /cases/:id` | casos: ver | `Caso`, eventos del más reciente al más antiguo |
| `GET /cases/responsables` | casos: ver | `{ responsables: PersonaRef[] }`: miembros activos |
| `POST /cases` | casos: editar | **201** `Caso` |
| `PATCH /cases/:id` | casos: editar | **200** `Caso` |

Cuerpo de `POST` y `PATCH` (todo junto, como lo deja el formulario):
```json
{ "titulo": "Despido intempestivo", "materia": "laboral", "estado": "en_tramite",
  "clienteId": "cli-1", "responsableId": "usr-…", "numeroJudicial": "17371-2026-00412",
  "descripcion": "Hechos y pretensión" }
```
- `titulo` 3 a 120; `materia` del catálogo; `clienteId` de esa empresa o
  `null`; `responsableId` un miembro activo; `numeroJudicial` opcional (letras,
  números y guiones, hasta 40); `descripcion` opcional, hasta 2000.
- **400 VALIDACION** con `campos` (`clienteId: "Ese cliente no existe"`,
  `responsableId: "Elige a alguien del equipo"`, …).
- Un cambio de estado agrega un evento `estado` ("Pendiente → Cerrado") con
  el autor. Lo mismo sirve para la auditoría.

## Clientes

### Tipos
```ts
TipoCliente = 'persona' | 'empresa'
ClienteResumen = { id, tipo, nombre, identificacion, totalCasos }   // cédula o RUC
Cliente = ClienteResumen & {
  contactoPrincipal | null,   // solo empresa
  correo | null, telefono | null, direccion | null, notas | null,
  responsable: PersonaRef | null, creadoEn, casos: CasoResumen[]
}
```

### Rutas
| Ruta | Permiso | Respuesta |
|---|---|---|
| `GET /clients` | clientes: ver | `{ clientes: ClienteResumen[] }` |
| `GET /clients/:id` | clientes: ver | `Cliente` con sus casos |
| `POST /clients` | clientes: editar | **201** `Cliente` (quien lo crea queda de responsable) |
| `PATCH /clients/:id` | clientes: editar | **200** `Cliente` |

Cuerpo: `{ tipo, nombre, identificacion, contactoPrincipal, correo, telefono, direccion, notas }`.
- Persona: cédula de 10 dígitos con su dígito verificador (módulo 10).
- Empresa: RUC de 13 dígitos con las reglas de "Crear empresa" (sin dígito
  verificador en sociedades y públicas).
- Correo y teléfono opcionales (teléfono: 7 a 15 dígitos).
- **409 CLIENTE_EXISTENTE** con `campos.identificacion` si esa cédula o RUC ya
  es cliente de la empresa.

## Lo que la app aún no usa
Documentos del caso y del cliente, exportar informe, grafo y preguntar a la IA
avisan "llega pronto". Paginación: con muchos casos convendrá `?cursor=`; la
app ya filtra en el teléfono, así que bastaría con traer por páginas.
