# Bandeja de revisión de la IA: borrador del frontend

> **Propuesta, no contrato.** La escribió el frontend para la pantalla
> "Validación de la IA" (diseño BandejaRevision) y el botón "Enviar a
> revisión" de Redactar. `docs/api/ia.md` la deja en **Pendiente: Aprobar IA**.
> Ya la usa la API simulada (`frontend/src/services/api/mock-revisiones.ts`).
> Cuando Joel escriba el contrato, manda el contrato: se ajusta la app y se
> borra este archivo.

Regla 1 de permisos: lo que produce la IA no se usa sin que un abogado lo
apruebe. Todo es de la empresa del token (`tid`), nunca del cuerpo.

| Ruta | Permiso | Para qué |
|---|---|---|
| `GET /ai-reviews?vista=` | `aprobar_ia` ver | La bandeja |
| `POST /ai-reviews` | `asistente_ia` editar | Enviar un borrador de escrito a revisión |
| `PATCH /ai-reviews/:id` | `aprobar_ia` editar | Aprobar, corregir o rechazar un escrito |

## Qué entra en la bandeja

Dos fuentes, en una sola lista:

- **Escritos**: los borradores de `POST /ia/redactar` que alguien envía con
  "Enviar a revisión". Es la única forma en que el servidor guarda ese texto:
  la persona lo pide. Igual que en `ia.md`, nunca va a la bitácora ni a los logs.
- **Documentos**: los que la IA ya analizó (`POST /documents/:id/analyze`,
  borrador de Docs). No se guardan dos veces: la bandeja los lee de
  `documentos`. Se deciden en su pantalla, con `PATCH /documents/:id/review`,
  que ya existe. Al aprobarlos, pasan a `aprobada`, o a `corregida` si se
  cambió algún dato.

Las respuestas del chat no entran: el servidor no las guarda (`ia.md`).

## Tipos

```ts
TipoRevision = 'escrito' | 'documento'
EstadoRevision = 'pendiente' | 'aprobada' | 'corregida' | 'rechazada'
RevisionIa = {
  id,                       // de un documento: "doc:<id del documento>"
  tipo,
  titulo,                   // tipo de escrito o nombre del archivo
  texto,                    // el borrador, o el resumen del documento
  notas: string[],          // notasRevision del escrito; [] en documentos
  caso: CasoRef | null,
  documentoId: string | null,
  estado,
  enviadoPor: PersonaRef, enviadoEn /* ISO */,
  revisadoPor: PersonaRef | null, revisadoEn: string | null,
  motivo: string | null     // solo en las rechazadas
}
```

## `GET /ai-reviews?vista=pendientes|aprobadas|corregidas`

`200` → `{ revisiones: RevisionIa[], pendientes: number }`

- `pendientes` es el total por revisar, sea cual sea la vista (va en el título
  de la pantalla).
- `corregidas` también trae las **rechazadas** (así lo agrupa el diseño).
- Orden: en `pendientes`, lo que más espera primero (`enviadoEn` ascendente).
  En las otras, lo último decidido primero (`revisadoEn` descendente).
- Sin `vista` o con otro valor: `400 VALIDACION` (`campos.vista`).
- Índice sugerido: `(tenant_id, estado, enviado_en)`.

## `POST /ai-reviews`

```json
{
  "tipoEscrito": "Demanda de alimentos",
  "texto": "SEÑOR JUEZ ... [NOMBRE DEL JUEZ]",
  "notasRevision": ["Completar [NOMBRE DEL JUEZ]"],
  "casoId": "uuid opcional"
}
```

- `tipoEscrito` obligatorio (hasta 100). `texto` obligatorio (hasta 50 000).
  `notasRevision` hasta 20. Campos de más (también `tenantId`): `400`.
- `casoId` de otra empresa o inexistente: `400` (`campos.casoId`).
- `201` → `RevisionIa` en `pendiente`.

## `PATCH /ai-reviews/:id`

Una de estas tres:

```json
{ "decision": "aprobar" }
{ "decision": "corregir", "texto": "texto corregido (hasta 50 000)" }
{ "decision": "rechazar", "motivo": "por qué (hasta 500)" }
```

- `200` → `RevisionIa` con `revisadoPor` y `revisadoEn`.
- `corregir` sin `texto`, o `rechazar` sin `motivo`: `400` con `campos`.
- **`409 YA_REVISADA`**: ya no estaba pendiente (otro abogado se adelantó).
  La app avisa y recarga la bandeja.
- **`409 REVISAR_EN_DOCUMENTO`**: es un documento; va por
  `PATCH /documents/:id/review`.
- `404 NO_ENCONTRADO` si el id no es de la empresa del token.
- Evento en la bitácora: `ia.revision.<decision>` con el id, sin el texto.

## Prueba e2e que pedimos

Otra empresa no ve la bandeja de la primera ni puede decidir sus escritos
(`404`). La app ya lo prueba contra la API simulada
(`frontend/src/features/revision/__tests__/revision-test.tsx`).
