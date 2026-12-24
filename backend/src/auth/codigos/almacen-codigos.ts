import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ErrorApi } from '../../comun/errores/error-api';
import { type Entorno, ENTORNO } from '../../config/entorno';
import type {
  CodigoVerificacion,
  Prisma,
  TipoCodigo,
} from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  CODIGOS_POR_HORA,
  coincide,
  ESPERA_REENVIO_MS,
  generarCodigo,
  hashCodigo,
  HORA_MS,
  INTENTOS_POR_CODIGO,
  VIGENCIA_MS,
} from './codigo-correo';

type Tx = Prisma.TransactionClient;

/** De quién es el código: una persona (B27) o la huella de un correo (B28). */
export type Dueno = { usuarioId: string } | { huellaCorreo: string };

const idDueno = (dueno: Dueno) =>
  'usuarioId' in dueno ? dueno.usuarioId : dueno.huellaCorreo;

/** 429 por pedir códigos muy seguido. Trae Retry-After. */
export class EsperaReenvio extends ErrorApi {
  constructor(esperaMs: number) {
    super(
      HttpStatus.TOO_MANY_REQUESTS,
      'ESPERA_REENVIO',
      'Espera unos segundos antes de pedir otro código.',
      null,
      esperaMs / 1000,
    );
  }
}

export const codigoIncorrecto = () => {
  const mensaje = 'El código no es correcto.';
  return new ErrorApi(HttpStatus.BAD_REQUEST, 'CODIGO_INCORRECTO', mensaje, {
    codigo: 'El código no es correcto',
  });
};

export const codigoExpirado = () =>
  new ErrorApi(
    HttpStatus.GONE,
    'CODIGO_EXPIRADO',
    'El código venció. Pide uno nuevo.',
  );

export const demasiadosIntentos = () =>
  new ErrorApi(
    HttpStatus.TOO_MANY_REQUESTS,
    'DEMASIADOS_INTENTOS',
    'Hiciste demasiados intentos con este código. Pide uno nuevo.',
  );

/**
 * Guarda y revisa los códigos de 6 dígitos por correo (B27 y B28). Solo vale
 * el **último** código de cada dueño: emitir uno nuevo deja sin efecto los
 * anteriores, sin tener que marcarlos.
 */
@Injectable()
export class AlmacenCodigos {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENTORNO) private readonly entorno: Entorno,
  ) {}

  /**
   * Crea un código nuevo y lo devuelve en claro (para enviarlo; no se guarda
   * así). Respeta el tope de 5 por hora y, con `esperar`, los 45 s desde el
   * anterior: si no, 429 ESPERA_REENVIO con Retry-After. El candado por dueño
   * evita que dos pedidos simultáneos se salten los límites.
   */
  async emitir(
    tx: Tx,
    dueno: Dueno,
    tipo: TipoCodigo,
    { esperar }: { esperar: boolean },
  ): Promise<string> {
    const clave = `codigos:${tipo}:${idDueno(dueno)}`;
    await tx.$executeRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${clave}::text))`;

    const ahora = Date.now();
    const deLaHora = await tx.codigoVerificacion.findMany({
      where: { ...dueno, tipo, creadoEn: { gt: new Date(ahora - HORA_MS) } },
      orderBy: { creadoEn: 'asc' },
      select: { creadoEn: true },
    });
    const ultimo = deLaHora.at(-1)?.creadoEn.getTime();
    if (esperar && ultimo !== undefined && ahora - ultimo < ESPERA_REENVIO_MS) {
      throw new EsperaReenvio(ultimo + ESPERA_REENVIO_MS - ahora);
    }
    if (deLaHora.length >= CODIGOS_POR_HORA) {
      throw new EsperaReenvio(deLaHora[0].creadoEn.getTime() + HORA_MS - ahora);
    }

    const codigo = generarCodigo();
    await tx.codigoVerificacion.create({
      data: {
        ...dueno,
        tipo,
        hashCodigo: hashCodigo(
          codigo,
          idDueno(dueno),
          this.entorno.JWT_SECRETO,
        ),
        // Las dos fechas con el mismo reloj (el de la app) con el que se
        // revisan los 45 s y la hora. El valor por defecto de la base es la
        // hora de inicio de la transacción, y en otro reloj.
        creadoEn: new Date(ahora),
        venceEn: new Date(ahora + VIGENCIA_MS),
      },
    });
    return codigo;
  }

  /**
   * El último código del dueño y si el escrito coincide. Sin código, ya usado
   * o vencido: 410 CODIGO_EXPIRADO. Con 5 intentos fallidos: 429. La
   * comparación se hace siempre (en tiempo constante), coincida o no.
   */
  async revisar(
    dueno: Dueno,
    tipo: TipoCodigo,
    escrito: string,
  ): Promise<{ pendiente: CodigoVerificacion; correcto: boolean }> {
    const pendiente = await this.prisma.codigoVerificacion.findFirst({
      where: { ...dueno, tipo },
      orderBy: [{ creadoEn: 'desc' }, { id: 'desc' }],
    });
    if (!pendiente || pendiente.usadoEn || pendiente.venceEn <= new Date()) {
      throw codigoExpirado();
    }
    if (pendiente.intentos >= INTENTOS_POR_CODIGO) throw demasiadosIntentos();
    const correcto = coincide(
      escrito,
      idDueno(dueno),
      pendiente.hashCodigo,
      this.entorno.JWT_SECRETO,
    );
    return { pendiente, correcto };
  }

  /**
   * Cuenta un intento fallido y lanza el error. Condicional: con varias
   * peticiones a la vez nunca se cuentan más de 5; la que no entra recibe 429.
   */
  async fallar(pendiente: CodigoVerificacion): Promise<never> {
    const { count } = await this.prisma.codigoVerificacion.updateMany({
      where: { id: pendiente.id, intentos: { lt: INTENTOS_POR_CODIGO } },
      data: { intentos: { increment: 1 } },
    });
    throw count === 0 ? demasiadosIntentos() : codigoIncorrecto();
  }

  /**
   * Marca el código como usado. Condicional: si otra petición lo usó, lo
   * agotó o venció en este instante, no sirve dos veces (410).
   */
  async consumir(tx: Tx, pendiente: CodigoVerificacion): Promise<void> {
    const { count } = await tx.codigoVerificacion.updateMany({
      where: {
        id: pendiente.id,
        usadoEn: null,
        intentos: { lt: INTENTOS_POR_CODIGO },
        venceEn: { gt: new Date() },
      },
      data: { usadoEn: new Date() },
    });
    if (count === 0) throw codigoExpirado();
  }
}
