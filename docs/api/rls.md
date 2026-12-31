# Seguridad a nivel de fila (RLS) en PostgreSQL (B36)

El aislamiento entre empresas no depende solo de que cada consulta filtre por
`tenant_id`: **PostgreSQL** solo devuelve, y solo deja escribir, las filas de
la empresa del contexto. Si un servicio olvida el filtro, la consulta no ve
otra empresa: devuelve menos filas o falla.

No cambia ningún contrato de la API. Es una barrera más, debajo del guard de
permisos y de los filtros del código.

Pruebas: [docs/pruebas/backend/rls-aislamiento.md](../pruebas/backend/rls-aislamiento.md).

## Qué tablas

Las seis con `tenant_id`: `roles`, `rol_permisos`, `membresias`,
`invitaciones`, `auditoria` y `consumos_ia`. Todas con `ENABLE` y `FORCE ROW LEVEL SECURITY`.

Las tablas sin `tenant_id` (`usuarios`, `sesiones`, `empresas`...) no llevan
RLS. Se protegen filtrando por el `sub` del JWT; ver la tabla de excepciones
en [CLAUDE.md](../../CLAUDE.md).

## Piezas

| Pieza | Dónde | Qué hace |
|---|---|---|
| Rol `leggal_api` | Migración `rls_aislamiento_empresas` | Rol sin login, no superusuario y **sin BYPASSRLS**. Puede leer y escribir datos, pero no cambiar la estructura ni tocar `_prisma_migrations`. En `auditoria` solo puede agregar: tiene revocados UPDATE y DELETE |
| Funciones `app_tenant_id()`, `app_usuario_id()`, `app_hash_invitacion()` | Misma migración | Leen el contexto con `current_setting('app.…', true)`. Sin valor devuelven `NULL`, y con `NULL` ninguna política deja pasar nada |
| Políticas | Misma migración | Una por tabla para la empresa del contexto, más las excepciones de lectura que se explican abajo |
| Conexión | `src/prisma/prisma.service.ts` | Cada conexión del pool entra con `options: -c role=leggal_api`. Aunque `DATABASE_URL` sea el superusuario de Docker, las consultas corren como `leggal_api` |
| Contexto por petición | `src/prisma/contexto-bd.ts` y `PrismaModule` | Un middleware abre un `AsyncLocalStorage` vacío en cada petición. `JwtAuthGuard` lo llena con `sub` (persona) y `tid` (empresa) |
| Extensión de Prisma | `PrismaService` | **Cada** consulta, sea de un modelo o SQL crudo, corre en una transacción que primero ejecuta `set_config('app.tenant_id', …, true)` y las otras dos variables. `$transaction(fn)` hace lo mismo al empezar y pasa a `fn` el cliente de la transacción |

### Por qué `set_config(..., true)` en una transacción

El `true` hace que el valor viva solo hasta el fin de la transacción. Las
conexiones del pool se reutilizan entre peticiones, así que un `SET` de sesión
dejaría la empresa de una persona pegada a la conexión que después usa otra.
Envolver cada consulta en una transacción cuesta unas idas más a la base, pero
evita ese error por completo. La e2e "dos peticiones a la vez" lo comprueba
con 30 consultas mezcladas.

### Reglas para el código

- **Lotes `$transaction([...])`:** no se permiten. `PrismaService` lanza un
  error, porque cada consulta del lote abriría su propia transacción. Hay que
  usar `$transaction(async (tx) => ...)`.
- **Esperar dentro de la petición:** una consulta de Prisma se ejecuta al
  hacer `await`, no al crearla. El contexto que cuenta es el del `await`, y
  dentro de un servicio de Nest siempre es el de la petición.
- **Cambiar el contexto en medio de una transacción:** `fijarContextoBd()`
  solo cambia las consultas que vengan **después** de abrirla. Para cruzar de
  empresa dentro de una transacción abierta se usa `usarEmpresaEnTransaccion`
  (ver abajo).
- **La bitácora se escribe con `createMany`.** Un `create` hace
  `INSERT … RETURNING`, y con RLS eso exige poder **leer** la fila recién
  escrita. Un login fallido sin cuenta no tiene ni empresa ni persona.

## Políticas

Las políticas de una misma operación se suman (OR).

| Tabla | Leer | Escribir |
|---|---|---|
| `roles` | Los de la empresa; **o** los roles de las membresías propias (`app.usuario_id`); **o** el rol del código que se está viendo (`app.hash_invitacion`) | Solo los de la empresa |
| `rol_permisos` | Solo la empresa | Solo la empresa |
| `membresias` | Las de la empresa; **o** las propias en cualquier empresa | Solo la empresa. Las propias se leen, pero no se pueden escribir |
| `invitaciones` | Las de la empresa; **o** la que tiene exactamente el hash del código que se está canjeando | Solo la empresa |
| `auditoria` | La de la empresa; **o** los eventos sin empresa de la propia persona | Agregar en la empresa o sin empresa (`tenant_id` nulo). Sin UPDATE ni DELETE para nadie |
| `consumos_ia` | Solo la empresa | Solo agregar en la empresa. Sin UPDATE ni DELETE para `leggal_api` (migración `consumos_ia`); se borra en cascada con la empresa |

"La empresa" quiere decir `tenant_id = app_tenant_id()`, que es el `tid` del
JWT. Escribir usa la misma condición en `WITH CHECK`, así que tampoco se puede
pasar una fila propia a otra empresa.

Las llaves foráneas y las cascadas (borrar una empresa o una persona) no pasan
por RLS: PostgreSQL las revisa como dueño de las tablas.

## Excepciones: flujos que cruzan empresas

### Solo lectura, por contexto de la persona o del código

Son las dos excepciones de índice que [CLAUDE.md](../../CLAUDE.md) ya
anticipaba, y nada más:

| Contexto | Lo pone | Abre | Lo usan |
|---|---|---|---|
| `app.usuario_id` | `JwtAuthGuard` (`sub`). También login y refresh, después de validar la contraseña o el refresh | Membresías propias y sus roles; eventos propios sin empresa | `GET /auth/me` (Mis empresas), login y refresh (¿sigue activa la última empresa?), `switch-tenant`, `GET /join-requests/me`, crear el espacio personal (¿ya existe?), el límite de 5 intentos con códigos |
| `app.hash_invitacion` | `InvitacionesService` en vista previa y canje, con el HMAC del código | Esa invitación y su rol | `POST /invitations/preview` y `/redeem` |

### Escritura en otra empresa: contexto de sistema explícito

Solo tres flujos escriben en una empresa que todavía no es la del JWT. Usan
`usarEmpresaEnTransaccion(tx, tenantId, cruce)`, donde `cruce` es un tipo
cerrado (`CruceDeEmpresa`). Agregar un cruce nuevo obliga a pasar por ese tipo
y por esta tabla:

| Cruce | Ruta | Qué se validó antes |
|---|---|---|
| `crear_empresa` | `POST /tenants` | La empresa la acaba de crear la persona, en la misma transacción |
| `canjear_codigo` | `POST /invitations/redeem` | El código existe, está vigente, no es de un espacio personal y la persona puede pedir entrar |
| `cancelar_solicitud` | `DELETE /join-requests/me/:id` | La solicitud es de la persona: se buscó por su `usuario_id` |

El cruce solo cambia `app.tenant_id` **dentro de esa transacción**. El
contexto de la petición queda como estaba y, al terminar la transacción, el
cruce se acaba.

### Sin contexto

Fuera de una petición (tareas, scripts) el contexto está vacío y la API no ve
filas de estas tablas. El seed (`npm run db:seed`) y las migraciones se
conectan con su propio cliente como dueño de las tablas, así que no pasan por
RLS.

### Migraciones de datos (cuidado)

Las tablas tienen `FORCE ROW LEVEL SECURITY`: las políticas rigen **también
para el dueño**. Solo un superusuario (o un rol con `BYPASSRLS`) se las salta.

- En Docker funciona porque `leggal` es superusuario. En el VPS
  (`docker-compose.prod.yml`) también: las migraciones corren con
  `POSTGRES_ADMIN_USUARIO`, el superusuario del contenedor.
- Si el dueño **no** es superusuario (por ejemplo, si la base pasa a un
  servicio administrado), una migración que lea o modifique filas de estas
  tablas (`UPDATE`, `INSERT ... SELECT`, `DELETE`) ve **0 filas** y termina
  sin error. Probado con un dueño `NOSUPERUSER`: `SELECT` devuelve 0 y
  `UPDATE` afecta 0; como superusuario, `UPDATE 2`.
- Los cambios de estructura (`ALTER TABLE`, índices, políticas) no se ven
  afectados.

Para que funcione igual con cualquier dueño, una migración de datos sobre
estas tablas tiene que, dentro de la misma migración y dentro de una
transacción explícita, quitar y volver a poner el `FORCE`:

```sql
BEGIN;
ALTER TABLE membresias NO FORCE ROW LEVEL SECURITY;
UPDATE membresias SET ...;
ALTER TABLE membresias FORCE ROW LEVEL SECURITY;
COMMIT;
```

Prisma no envuelve la migración en una transacción: el `BEGIN`/`COMMIT`
explícito hace que, si algo falla, el `FORCE` no quede apagado. Sin él,
`prisma migrate deploy` falla (P3018) pero la tabla se queda con
`relforcerowsecurity = false`. Después de desplegarla, revisa el número de
filas afectadas.

## Entornos

### Docker (desarrollo y pruebas)

`DATABASE_URL` usa `leggal`, el superusuario que crea el contenedor. La
migración crea `leggal_api` y se lo asigna a `leggal`, y la API cambia a ese
rol al conectar. Las pruebas e2e usan `test/bd-admin.ts` (sin cambiar de rol)
para preparar datos y revisar la base desde afuera.

Límite conocido: un superusuario puede volver a su rol con `RESET ROLE`. Por
eso, en producción la API no debe conectarse como superusuario.

### Producción (B15–B17)

Lo arma `docker-compose.prod.yml`. La guía completa está en
[docs/despliegue/produccion-vps.md](../despliegue/produccion-vps.md).

1. Las migraciones (servicio `migrar`) corren con el **administrador**
   (`POSTGRES_ADMIN_USUARIO`), dueño de las tablas. Es quien crea
   `leggal_api` la primera vez.
2. La API usa **otro** usuario, solo para ella (`POSTGRES_API_USUARIO`,
   normalmente `leggal_app`): con login, `NOSUPERUSER NOBYPASSRLS` y miembro
   de `leggal_api`. Lo crea y lo corrige en cada despliegue
   `infra/postgres/usuario-api.sh`, que se detiene si el usuario terminó con
   permisos de más.
3. Con ese usuario, `RESET ROLE` lo deja en `leggal_app`, que tampoco es
   dueño ni se salta RLS. La API nunca recibe la clave del administrador.

## Qué no cubre

- **No reemplaza al guard de permisos.** RLS dice de qué empresa son las filas,
  no qué puede hacer cada rol dentro de ella.
- **No revisa que el `tid` siga vigente.** El contexto es el `tid` firmado del
  JWT. Si a alguien lo quitan de la empresa, `PermisosGuard` corta en la
  siguiente petición (sin caché, B43). RLS no lo ve.
- **Las tablas sin `tenant_id`** siguen protegidas por los filtros del código,
  con el `sub` del JWT.
