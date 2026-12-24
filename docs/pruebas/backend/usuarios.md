# Pruebas: consultas de @usuario (B33)

> Contrato que se prueba: [`docs/api/empresas.md`](../../api/empresas.md#consultas-de-usuario-b33).
> Cómo correr las pruebas: [`docs/pruebas/backend.md`](../backend.md).

Fecha: 2026-11-29 · Rama: `chore/conexion-local-expo` · Responsable: Joel

## Resumen

| Tipo | Archivo | Casos | Resultado |
|---|---|---|---|
| Unitarias | `src/usuarios/sugerencias.spec.ts` | 5 | ✅ |
| Unitarias | `src/comun/limite/limitador-ventana.spec.ts` | 4 | ✅ |
| E2E (PostgreSQL real) | `test/usuarios.e2e-spec.ts` | 16 | ✅ |

Las e2e usan correos `@pruebas-b33.leggal.test` y @usuarios con letras al
azar, para no chocar con otras corridas. Al terminar borran a esas personas y
su bitácora.

## Unitarias

| Qué se prueba | Esperado |
|---|---|
| Sugerencias con nombre y apellidos | `andrea.ruiz`, `andrearuiz`, `aruiz`, `ruiz.andrea`...; sin tildes (`José Núñez` → `jose.nunez`); con 4 palabras toma la penúltima como apellido |
| Una sola palabra | `andrea`, `andrea.legal`, `andrea_legal` |
| Nombres raros (muy largos, con guion, apóstrofo o reservados) | Todas las sugerencias cumplen el formato, ninguna es reservada y no se repiten |
| Respaldo | Siempre hay variantes con número (`andrea.ruiz1`...) |
| Sin letras | Lista vacía |
| Limitador: hasta el máximo | Deja pasar y después devuelve cuánto falta para que se libere un uso |
| Limitador: ventana deslizante | Al salir el uso más viejo vuelve a dejar pasar; los rechazos no cuentan |
| Limitador: claves | Cada persona cuenta por separado; las claves viejas se limpian |

## E2E

### `GET /usuarios/disponible`

| Caso | Esperado | Resultado |
|---|---|---|
| @usuario libre, escrito con `@`, espacios y mayúsculas | `200` con el @usuario normalizado y `disponible: true` | ✅ |
| **Aislamiento**: @usuario de otra persona | `disponible: false` para Ana; `true` para su dueño | ✅ |
| Nombre reservado (`Soporte`) | `200` con `soporte` y `disponible: false` | ✅ |
| Sin parámetro, corto, empieza con número, `..`, termina en punto, guion | `400 VALIDACION` solo en `campos.usuario` | ✅ |
| Sin token | `401` | ✅ |

### `GET /usuarios/sugerencias`

| Caso | Esperado | Resultado |
|---|---|---|
| Nombre con dos apellidos | `200` con exactamente 3: `n.a`, `na`, `{inicial}a` | ✅ |
| **Aislamiento**: la primera opción es el @usuario de otra persona | A Ana no se le sugiere (siguen siendo 3); a su dueño sí, en primer lugar | ✅ |
| Sin letras (`123 !!`) | `200` con lista vacía | ✅ |
| Menos de 2 caracteres | `400 VALIDACION` en `campos.nombre` | ✅ |
| Sin token | `401` | ✅ |

### Límite

| Caso | Esperado | Resultado |
|---|---|---|
| 60 consultas en el minuto (30 de cada ruta) y una más | `429 DEMASIADOS_INTENTOS` con `Retry-After` entre 1 y 60 en las dos rutas; otra persona sigue consultando | ✅ |

## Las pruebas detectan errores reales

| Cambio a propósito | E2E que fallaron |
|---|---|
| El @usuario propio aparece como ocupado | 1 |
| Las sugerencias excluyen también el @usuario propio | 1 |
| Sin límite de consultas | 1 |
| Los reservados aparecen como libres | 1 |
