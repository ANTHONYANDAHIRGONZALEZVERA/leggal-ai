import { randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';
import { ErrorApi } from '../comun/errores/error-api';
import { filaAuditoria } from '../auditoria/fila-auditoria';
import type { ContextoPeticion } from '../comun/peticion/contexto-peticion';
import { type Entorno, ENTORNO } from '../config/entorno';
import { Prisma, type Sesion, type Usuario } from '../generated/prisma/client';
import { desactivarTokensPush } from '../notificaciones/tokens-push';
import { fijarContextoBd } from '../prisma/contexto-bd';
import { PrismaService } from '../prisma/prisma.service';
import { VerificacionCorreoService } from './codigos/verificacion.service';
import type { SesionActual } from './guardia/sesion-actual';
import type {
  DatosLogin,
  DatosRefresco,
  DatosRegistro,
  RespuestaSesion,
  RespuestaYo,
} from './esquemas';
import { hashRefresco, TokensService } from './tokens.service';
import { aUsuarioApi } from './usuario-api';

type ClienteBd = PrismaService | Prisma.TransactionClient;

/** Membresías que /auth/me muestra (contrato): ni rechazadas ni suspendidas. */
const ESTADOS_VISIBLES = ['activa', 'en_espera'] as const;
type SesionConUsuario = Sesion & { usuario: Usuario };

// Errores del contrato que se repiten en varios flujos.
const credencialesInvalidas = () =>
  new ErrorApi(
    HttpStatus.UNAUTHORIZED,
    'CREDENCIALES_INVALIDAS',
    'El correo o la contraseña no son correctos.',
  );
const refrescoInvalido = () =>
  new ErrorApi(
    HttpStatus.UNAUTHORIZED,
    'REFRESCO_INVALIDO',
    'Tu sesión expiró. Vuelve a iniciar sesión.',
  );
const sesionRevocada = () =>
  new ErrorApi(
    HttpStatus.UNAUTHORIZED,
    'SESION_REVOCADA',
    'Tu sesión se cerró por seguridad. Vuelve a iniciar sesión.',
  );

/**
 * Candado de las sesiones de una persona, hasta el fin de la transacción.
 * Ordena la rotación del refresh y "Cerrar sesión en otros dispositivos":
 * en READ COMMITTED, el UPDATE de logout-others no ve la fila nueva que un
 * refresh simultáneo de otro teléfono confirma en ese instante, y esa sesión
 * (la del ladrón, que renueva sola) seguiría viva. Con el candado, el que
 * llega segundo espera y ve lo que hizo el primero.
 */
const bloquearSesiones = (tx: Prisma.TransactionClient, usuarioId: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`sesiones:${usuarioId}`}::text))`;

@Injectable()
export class AuthService {
  /**
   * Hash de una contraseña que nadie tiene. Se verifica contra él cuando el
   * correo no existe, para que esa respuesta tarde lo mismo que una contraseña
   * equivocada y el tiempo no revele qué correos tienen cuenta.
   */
  private hashFalso?: Promise<string>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokensService,
    @Inject(ENTORNO) private readonly entorno: Entorno,
    private readonly verificacion: VerificacionCorreoService,
  ) {}

  /**
   * B05: crea la cuenta, guarda la aceptación legal y abre la primera sesión.
   * B27: además le envía el código para verificar el correo.
   */
  async registrar(
    datos: DatosRegistro,
    contexto: ContextoPeticion,
  ): Promise<RespuestaSesion> {
    const hashContrasena = await argon2.hash(datos.contrasena, {
      type: argon2.argon2id,
    });
    let creada: {
      respuesta: RespuestaSesion;
      usuario: Usuario;
      codigo: string;
    };
    try {
      // Todo o nada: no puede quedar una cuenta sin su aceptación legal.
      creada = await this.prisma.$transaction(async (tx) => {
        const usuario = await tx.usuario.create({
          data: { nombre: datos.nombre, correo: datos.correo, hashContrasena },
        });
        await this.guardarAceptaciones(tx, usuario.id, contexto);
        // Antes de tener empresa: sin tenant (B46).
        await tx.auditoria.createMany({
          data: filaAuditoria({
            tenantId: null,
            actorId: usuario.id,
            accion: 'auth.registro',
            entidad: { tipo: 'usuario', id: usuario.id },
            contexto,
          }),
        });
        const codigo = await this.verificacion.emitirAlRegistrarse(tx, usuario);
        const respuesta = await this.abrirSesion(tx, usuario, contexto);
        return { respuesta, usuario, codigo };
      });
    } catch (error) {
      // El índice único de correo resuelve también dos registros simultáneos.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ErrorApi(
          HttpStatus.CONFLICT,
          'CORREO_EN_USO',
          'Ya existe una cuenta con este correo. Inicia sesión o recupera tu contraseña.',
        );
      }
      throw error;
    }
    // Después del commit: si el correo no sale, la cuenta igual existe y la
    // persona pide otro código desde "Revisa tu correo".
    await this.verificacion.enviarCodigo(creada.usuario, creada.codigo);
    return creada.respuesta;
  }

  /** B05: valida la contraseña y abre una sesión nueva. */
  async iniciarSesion(
    datos: DatosLogin,
    contexto: ContextoPeticion,
  ): Promise<RespuestaSesion> {
    const usuario = await this.prisma.usuario.findUnique({
      where: { correo: datos.correo },
    });
    // Sin cuenta o solo con Google: se verifica igual contra un hash falso,
    // y la respuesta es la misma que con una contraseña equivocada.
    const hash = usuario?.hashContrasena ?? (await this.obtenerHashFalso());
    const coincide = await argon2.verify(hash, datos.contrasena);
    if (!usuario?.hashContrasena || !coincide) {
      await this.loginFallido(usuario?.id ?? null, 'credenciales', contexto);
      throw credencialesInvalidas();
    }
    // Recién aquí, con la contraseña correcta: así "suspendida" no sirve para
    // averiguar qué correos existen.
    if (usuario.estado !== 'activo') {
      await this.loginFallido(usuario.id, 'usuario_inactivo', contexto);
      throw new ErrorApi(
        HttpStatus.FORBIDDEN,
        'USUARIO_INACTIVO',
        'Tu cuenta está suspendida. Escríbenos si crees que es un error.',
      );
    }
    return this.entrar(usuario, contexto);
  }

  /**
   * Abre la sesión de alguien que ya probó quién es (con su contraseña o con
   * Google, B32) y lo deja en la bitácora. Recupera la última empresa en la
   * que trabajó, si su membresía sigue activa (contrato del login). Si no,
   * entra sin empresa (tid nulo).
   */
  async entrar(
    usuario: Usuario,
    contexto: ContextoPeticion,
    detalle?: Prisma.InputJsonObject,
  ): Promise<RespuestaSesion> {
    // Para leer esa membresía, RLS necesita saber quién es (B36).
    fijarContextoBd({ usuarioId: usuario.id });
    return this.prisma.$transaction(async (tx) => {
      const sesion = await this.abrirSesion(tx, usuario, contexto, {
        empresaActivaId: usuario.ultimaEmpresaId,
      });
      await tx.auditoria.createMany({
        data: filaAuditoria({
          tenantId: null,
          actorId: usuario.id,
          accion: 'auth.login',
          entidad: { tipo: 'usuario', id: usuario.id },
          contexto,
          ...(detalle && { detalle }),
        }),
      });
      return sesion;
    });
  }

  /**
   * Un login fallido queda en la bitácora (B46) para poder ver intentos de
   * fuerza bruta. Sin el correo escrito: si no es de una cuenta, es un dato
   * de alguien más (o un error de tipeo) y no hace falta guardarlo; si lo es,
   * ya está el actor. Nunca la contraseña.
   */
  async loginFallido(
    actorId: string | null,
    motivo: 'credenciales' | 'usuario_inactivo',
    contexto: ContextoPeticion,
    metodo?: 'google',
  ): Promise<void> {
    await this.prisma.auditoria.createMany({
      data: filaAuditoria({
        tenantId: null,
        actorId,
        accion: 'auth.login_fallido',
        ...(actorId && { entidad: { tipo: 'usuario', id: actorId } }),
        contexto,
        detalle: { motivo, ...(metodo && { metodo }) },
      }),
    });
  }

  /**
   * Guarda que la persona aceptó los Términos y la Política. La versión la
   * pone el servidor: la app solo dice que aceptó.
   */
  async guardarAceptaciones(
    tx: Prisma.TransactionClient,
    usuarioId: string,
    contexto: ContextoPeticion,
  ): Promise<void> {
    await tx.aceptacionLegal.createMany({
      data: (
        [
          { documento: 'terminos', version: this.entorno.VERSION_TERMINOS },
          { documento: 'privacidad', version: this.entorno.VERSION_PRIVACIDAD },
        ] as const
      ).map((aceptacion) => ({ ...aceptacion, usuarioId, ip: contexto.ip })),
    });
  }

  /**
   * B07: rota el refresh dentro de su familia. Un refresh ya usado es señal de
   * robo y cierra todas las sesiones de la persona, salvo dentro de la
   * ventana de gracia (la respuesta anterior se pudo perder en la red móvil).
   */
  async renovar(
    datos: DatosRefresco,
    contexto: ContextoPeticion,
  ): Promise<RespuestaSesion> {
    const ahora = new Date();
    const sesion = await this.prisma.sesion.findUnique({
      where: { hashRefresco: hashRefresco(datos.tokenRefresco) },
      include: { usuario: true },
    });
    if (!sesion) {
      throw refrescoInvalido();
    }
    // Sesión cerrada (logout, robo detectado antes): no se revoca nada más.
    if (sesion.revocadoEn) {
      throw sesionRevocada();
    }
    // RLS (B36): la nueva sesión revisa la membresía de la persona en su
    // empresa activa.
    fijarContextoBd({ usuarioId: sesion.usuarioId });
    if (sesion.usadoEn) {
      return this.renovarReutilizado(sesion, contexto, ahora);
    }
    if (sesion.venceEn <= ahora) {
      throw refrescoInvalido();
    }
    // Cuenta suspendida con la sesión abierta: se cierra la sesión y la app
    // vuelve al login, que le explica el motivo (403 USUARIO_INACTIVO).
    if (sesion.usuario.estado !== 'activo') {
      await this.revocarFamilia(sesion.usuarioId, sesion.familiaId, ahora);
      throw sesionRevocada();
    }

    const respuesta = await this.prisma.$transaction(async (tx) => {
      await bloquearSesiones(tx, sesion.usuarioId);
      // Condicional: si otra petición lo usó (o logout-others lo revocó) en
      // este mismo instante, no lo marca y se trata como reutilizado (abajo).
      const { count } = await tx.sesion.updateMany({
        where: { id: sesion.id, usadoEn: null, revocadoEn: null },
        data: { usadoEn: ahora },
      });
      return count === 1
        ? this.abrirSesion(tx, sesion.usuario, contexto, sesion)
        : null;
    });
    if (respuesta) {
      return respuesta;
    }
    const actual = await this.prisma.sesion.findUniqueOrThrow({
      where: { id: sesion.id },
      include: { usuario: true },
    });
    if (actual.revocadoEn || !actual.usadoEn) {
      throw sesionRevocada();
    }
    return this.renovarReutilizado(actual, contexto, ahora);
  }

  /** Un refresh que ya se usó: ventana de gracia o robo. */
  private async renovarReutilizado(
    sesion: SesionConUsuario,
    contexto: ContextoPeticion,
    ahora: Date,
  ): Promise<RespuestaSesion> {
    const usadoHaceMs = ahora.getTime() - sesion.usadoEn!.getTime();
    const dentroDeGracia =
      usadoHaceMs <= this.tokens.msGracia &&
      sesion.venceEn > ahora &&
      sesion.usuario.estado === 'activo';

    if (!dentroDeGracia) {
      // Robo: alguien tiene un refresh viejo. Se cierran todas las sesiones
      // de la persona, no solo esta familia.
      await this.prisma.$transaction(async (tx) => {
        await tx.sesion.updateMany({
          where: { usuarioId: sesion.usuarioId, revocadoEn: null },
          data: { revocadoEn: ahora },
        });
        // Sin sesiones abiertas, ningún teléfono debe seguir recibiendo avisos.
        await desactivarTokensPush(tx, sesion.usuarioId);
      });
      throw sesionRevocada();
    }

    // Gracia: el par que se emitió en la rotación anterior nunca llegó a la
    // app. Se deja sin efecto (marcado como usado) y se emite uno nuevo en la
    // misma familia, sin exigir el mismo X-Dispositivo.
    return this.prisma.$transaction(async (tx) => {
      await bloquearSesiones(tx, sesion.usuarioId);
      // La empresa sale de la fila más nueva de la familia, no de la
      // reutilizada: si entre medio hubo un switch-tenant, la reutilizada
      // todavía apunta a la empresa anterior y la sesión volvería a ella.
      const masNueva = await tx.sesion.findFirstOrThrow({
        where: { familiaId: sesion.familiaId },
        orderBy: { creadoEn: 'desc' },
      });
      // logout-others (o un logout) la cerró mientras esperaba el candado.
      if (masNueva.revocadoEn) throw sesionRevocada();
      await tx.sesion.updateMany({
        where: {
          familiaId: sesion.familiaId,
          usadoEn: null,
          revocadoEn: null,
        },
        data: { usadoEn: ahora },
      });
      return this.abrirSesion(tx, sesion.usuario, contexto, masNueva);
    });
  }

  /**
   * B45, POST /auth/switch-tenant (y la entrada a una empresa recién creada o
   * con acceso directo): la misma sesión (sid) pasa a otra empresa.
   *
   * El refresh vigente de la sesión se **revoca** en lugar de marcarse como
   * usado: así, si la app lo vuelve a enviar, recibe 401 SESION_REVOCADA y
   * nada más. Marcado como usado, dentro de la ventana de gracia devolvería
   * un par con la empresa anterior, y fuera de ella se tomaría como robo y
   * cerraría todas las sesiones. Por eso la app no debe mandar un refresh y un
   * switch-tenant a la vez (contrato).
   *
   * Exige membresía activa en esa empresa (403 SIN_ACCESO_EMPRESA).
   */
  async entrarAEmpresa(
    bd: ClienteBd,
    sesion: SesionActual,
    empresaId: string,
    contexto: ContextoPeticion,
  ): Promise<RespuestaSesion> {
    if (!(await membresiaActiva(bd, sesion.usuarioId, empresaId))) {
      throw new ErrorApi(
        HttpStatus.FORBIDDEN,
        'SIN_ACCESO_EMPRESA',
        'No tienes acceso a esta empresa.',
      );
    }
    await bd.sesion.updateMany({
      where: {
        familiaId: sesion.sesionId,
        usuarioId: sesion.usuarioId,
        usadoEn: null,
        revocadoEn: null,
      },
      data: { revocadoEn: new Date() },
    });
    // La próxima vez que inicie sesión entra directo aquí.
    const usuario = await bd.usuario.update({
      where: { id: sesion.usuarioId },
      data: { ultimaEmpresaId: empresaId },
    });
    return this.abrirSesion(bd, usuario, contexto, {
      familiaId: sesion.sesionId,
      empresaActivaId: empresaId,
    });
  }

  /** B45: cambia de empresa en una transacción (revocar + crear van juntos). */
  cambiarEmpresa(
    sesion: SesionActual,
    empresaId: string,
    contexto: ContextoPeticion,
  ): Promise<RespuestaSesion> {
    return this.prisma.$transaction((tx) =>
      this.entrarAEmpresa(tx, sesion, empresaId, contexto),
    );
  }

  /**
   * Crea una fila en `sesiones` y arma la respuesta del contrato. Sin
   * `familiaId`, empieza un inicio de sesión nuevo; con él, es una rotación y
   * conserva el sid.
   *
   * La empresa pedida solo se conserva si la membresía sigue **activa**: si a
   * la persona la suspendieron o la quitaron de esa empresa, el token nuevo
   * sale sin empresa (tid nulo) y /auth/me no la muestra como activa.
   */
  private async abrirSesion(
    bd: ClienteBd,
    usuario: Usuario,
    contexto: ContextoPeticion,
    {
      familiaId,
      empresaActivaId,
    }: Partial<Pick<Sesion, 'familiaId' | 'empresaActivaId'>> = {},
  ): Promise<RespuestaSesion> {
    const empresaVigente =
      empresaActivaId &&
      (await membresiaActiva(bd, usuario.id, empresaActivaId))
        ? empresaActivaId
        : null;
    const refresco = this.tokens.nuevoRefresco();
    const fila = await bd.sesion.create({
      data: {
        familiaId: familiaId ?? randomUUID(),
        usuarioId: usuario.id,
        hashRefresco: refresco.hash,
        empresaActivaId: empresaVigente,
        dispositivo: contexto.dispositivo,
        ip: contexto.ip,
        venceEn: this.tokens.vencimientoRefresco(new Date()),
      },
    });
    return {
      tokenAcceso: this.tokens.firmarAcceso({
        sub: usuario.id,
        tid: fila.empresaActivaId,
        sid: fila.familiaId,
      }),
      tokenRefresco: refresco.token,
      venceEn: this.tokens.segundosAcceso,
      usuario: aUsuarioApi(usuario),
    };
  }

  /**
   * B11, GET /auth/me: la persona y sus empresas. Las membresías se buscan por
   * el usuario del token (nunca por un id que mande la app), así cada quien
   * ve solo las suyas. Solo activas y en espera, como pide el contrato.
   */
  async obtenerYo(sesion: SesionActual): Promise<RespuestaYo> {
    const usuario =
      sesion.usuario ??
      (await this.prisma.usuario.findUniqueOrThrow({
        where: { id: sesion.usuarioId },
      }));
    const membresias = await this.prisma.membresia.findMany({
      where: {
        usuarioId: sesion.usuarioId,
        estado: { in: [...ESTADOS_VISIBLES] },
      },
      include: { empresa: true, rol: true },
      orderBy: { creadoEn: 'asc' },
    });
    return {
      usuario: aUsuarioApi(usuario),
      empresaActivaId: sesion.empresaId,
      empresas: membresias.map((m) => ({
        id: m.empresa.id,
        nombre: m.empresa.nombre,
        tipo: m.empresa.tipo,
        rol: m.rol.nombre,
        // El filtro de arriba garantiza que es uno de los dos visibles.
        estadoMembresia: m.estado as (typeof ESTADOS_VISIBLES)[number],
      })),
    };
  }

  /**
   * B11, POST /auth/logout: revoca la sesión del token (toda la familia del
   * sid). Las otras sesiones de la persona siguen abiertas. Idempotente: si ya
   * estaba cerrada, no cambia nada y la ruta responde 204 igual.
   */
  async cerrarSesion(sesion: SesionActual): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.sesion.updateMany({
        // usuarioId además del sid: un sid ajeno no cierra nada.
        where: {
          familiaId: sesion.sesionId,
          usuarioId: sesion.usuarioId,
          revocadoEn: null,
        },
        data: { revocadoEn: new Date() },
      });
      // El teléfono deja de recibir avisos de esta cuenta, aunque la app no
      // alcance a llamar a DELETE /users/me/push-tokens.
      await desactivarTokensPush(tx, sesion.usuarioId, {
        sesionId: sesion.sesionId,
      });
    });
  }

  /**
   * B30, POST /auth/logout-others ("Cerrar sesión en otros dispositivos" en
   * Seguridad): revoca todas las sesiones de la persona menos la del token, y
   * esos teléfonos dejan de recibir avisos. Devuelve cuántas sesiones
   * seguían abiertas (sin contar las que ya habían vencido), para que la app
   * diga "Cerramos 2 sesiones".
   */
  async cerrarOtrasSesiones(
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<{ sesionesCerradas: number }> {
    const ahora = new Date();
    return this.prisma.$transaction(async (tx) => {
      // Espera a que termine un refresh en curso de otro teléfono: así revoca
      // también la fila nueva que ese refresh acaba de crear.
      await bloquearSesiones(tx, sesion.usuarioId);
      const revocadas = await tx.sesion.updateManyAndReturn({
        where: {
          usuarioId: sesion.usuarioId,
          familiaId: { not: sesion.sesionId },
          revocadoEn: null,
        },
        data: { revocadoEn: ahora },
        select: { familiaId: true, usadoEn: true, venceEn: true },
      });
      // Una sesión es una familia; está abierta si su refresh vigente (el
      // que no se usó) no venció. Las filas ya rotadas no cuentan aparte.
      const sesionesCerradas = new Set(
        revocadas
          .filter((f) => f.usadoEn === null && f.venceEn > ahora)
          .map((f) => f.familiaId),
      ).size;
      await desactivarTokensPush(tx, sesion.usuarioId, {
        exceptoSesionId: sesion.sesionId,
      });
      await tx.auditoria.createMany({
        data: filaAuditoria({
          tenantId: null,
          actorId: sesion.usuarioId,
          accion: 'auth.cerrar_otras_sesiones',
          entidad: { tipo: 'usuario', id: sesion.usuarioId },
          contexto,
          detalle: { sesionesCerradas },
        }),
      });
      return { sesionesCerradas };
    });
  }

  private async revocarFamilia(
    usuarioId: string,
    familiaId: string,
    ahora: Date,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.sesion.updateMany({
        where: { familiaId, revocadoEn: null },
        data: { revocadoEn: ahora },
      });
      await desactivarTokensPush(tx, usuarioId, { sesionId: familiaId });
    });
  }

  private obtenerHashFalso(): Promise<string> {
    this.hashFalso ??= argon2.hash(randomUUID(), { type: argon2.argon2id });
    return this.hashFalso;
  }
}

/** ¿La persona es miembro activo de esa empresa? */
async function membresiaActiva(
  bd: ClienteBd,
  usuarioId: string,
  empresaId: string,
): Promise<boolean> {
  const membresia = await bd.membresia.findUnique({
    where: { tenantId_usuarioId: { tenantId: empresaId, usuarioId } },
    select: { estado: true },
  });
  return membresia?.estado === 'activa';
}
