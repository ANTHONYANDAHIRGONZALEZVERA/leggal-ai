import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  ALMACENAMIENTO,
  type Almacenamiento,
} from '../almacenamiento/almacenamientos';
import { claveDocumento, empresaDeClave } from '../almacenamiento/claves';
import { filaAuditoria } from '../auditoria/fila-auditoria';
import type { SesionActual } from '../auth/guardia/sesion-actual';
import { ErrorApi } from '../comun/errores/error-api';
import type { ContextoPeticion } from '../comun/peticion/contexto-peticion';
import { type Entorno, ENTORNO } from '../config/entorno';
import { Prisma } from '../generated/prisma/client';
import type { TipoArchivo } from '../generated/prisma/enums';
import { MAXIMOS_IA, type RespuestaAnalisis } from '../ia/esquemas';
import { IaService } from '../ia/ia.service';
import { ADVERTENCIA_LEGAL } from '../ia/instrucciones';
import { CachePermisos } from '../permisos/cache-permisos';
import { alcanzaNivel, type ModuloClave } from '../permisos/catalogo';
import { PrismaService } from '../prisma/prisma.service';
import type {
  DatoExtraido,
  DatosNuevoDocumento,
  DatosPedidoSubida,
  DatosRevision,
  Documento,
  DocumentoResumen,
  FiltroDocumentos,
  UrlSubida,
} from './esquemas';
import {
  extraerTextoDocx,
  extraerTextoPdf,
  type TextoExtraido,
} from './extraer-texto';
import {
  archivoMuyGrande,
  type ExtensionDocumento,
  exigirTamano,
  extensionPara,
  firmaCoincide,
} from './limites';
import {
  firmarSubida,
  llaveSubidas,
  type PermisoSubida,
  VIDA_URL_SUBIDA_MS,
  verificarSubida,
} from './url-firmada';

/** Content-Type con el que se sube cada extensión. */
const MIME: Record<ExtensionDocumento, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  jpg: 'image/jpeg',
  png: 'image/png',
};

const TIPO_DE_EXTENSION: Record<ExtensionDocumento, TipoArchivo> = {
  pdf: 'pdf',
  docx: 'docx',
  jpg: 'imagen',
  png: 'imagen',
};

const NOMBRE_TIPO: Record<ExtensionDocumento, string> = {
  pdf: 'un PDF',
  docx: 'un documento de Word (DOCX)',
  jpg: 'una imagen JPG',
  png: 'una imagen PNG',
};

/** Documentos de la lista, como máximo (v1, sin paginación). */
export const MAX_LISTA_DOCUMENTOS = 100;

const PERSONA = { select: { id: true, nombre: true, nombreVisible: true } };
const CON_PERSONAS = { subidoPor: PERSONA, revisadoPor: PERSONA } as const;
type FilaDocumento = Prisma.DocumentoGetPayload<{
  include: typeof CON_PERSONAS;
}>;

const noEncontrado = () =>
  new ErrorApi(
    HttpStatus.NOT_FOUND,
    'NO_ENCONTRADO',
    'No encontramos ese documento en tu empresa.',
  );

const urlInvalida = (mensaje: string) =>
  new ErrorApi(HttpStatus.FORBIDDEN, 'URL_SUBIDA_INVALIDA', mensaje);

/**
 * Documentos de la empresa (docs/api/documentos.md). La empresa sale siempre
 * del token, nunca del cuerpo, y además RLS filtra cada consulta. Tope de
 * 10 MB (MAX_BYTES_DOCUMENTO_IA) en cada paso: URL de subida, subida,
 * registro y antes de analizar.
 */
@Injectable()
export class DocumentosService {
  private readonly llave: Buffer;

  constructor(
    private readonly prisma: PrismaService,
    private readonly ia: IaService,
    private readonly permisos: CachePermisos,
    @Inject(ALMACENAMIENTO) private readonly almacenamiento: Almacenamiento,
    @Inject(ENTORNO) entorno: Entorno,
  ) {
    this.llave = llaveSubidas(entorno.JWT_SECRETO);
  }

  /**
   * POST /documents/upload-url: revisa tipo y tamaño declarados y firma una
   * URL para subir a una clave nueva de la empresa. `base` es el origen
   * público de la API (http://host:puerto), sacado de la petición.
   */
  urlSubida(
    datos: DatosPedidoSubida,
    sesion: SesionActual,
    base: string,
    ahora = Date.now(),
  ): UrlSubida {
    exigirTamano(datos.tamano);
    const extension = extensionPara(datos.tipo, datos.nombre);
    if (!extension) {
      throw ErrorApi.validacion({
        nombre: 'La imagen tiene que ser JPG o PNG',
      });
    }
    const clave = claveDocumento(empresaDe(sesion), extension);
    const vence = ahora + VIDA_URL_SUBIDA_MS;
    const token = firmarSubida(this.llave, {
      clave,
      tamano: datos.tamano,
      vence,
    });
    return {
      clave,
      url: `${base}/documents/upload/${token}`,
      cabeceras: { 'Content-Type': MIME[extension] },
      venceEn: new Date(vence).toISOString(),
      tamanoMaximo: datos.tamano,
    };
  }

  /** El permiso del token de PUT /documents/upload/:token, o 403. */
  permisoSubida(token: string): PermisoSubida {
    const permiso = verificarSubida(this.llave, token);
    if (!permiso || !empresaDeClave(permiso.clave)) {
      throw urlInvalida(
        'La dirección para subir venció o no es válida. Vuelve a intentarlo.',
      );
    }
    return permiso;
  }

  /**
   * PUT /documents/upload/:token: guarda el archivo si cabe en lo declarado
   * (y en 10 MB) y si su firma corresponde al tipo. Una URL sirve una vez.
   */
  async guardarSubida(permiso: PermisoSubida, datos: Buffer): Promise<void> {
    exigirTamano(datos.length);
    if (datos.length > permiso.tamano) throw archivoMuyGrande();
    if (datos.length === 0) {
      throw ErrorApi.validacion({ archivo: 'El archivo está vacío' });
    }
    const extension = extensionDeClave(permiso.clave);
    if (!firmaCoincide(extension, datos)) {
      throw ErrorApi.validacion({
        archivo: `El archivo no es ${NOMBRE_TIPO[extension]}`,
      });
    }
    try {
      await this.almacenamiento.guardar(permiso.clave, datos);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
        throw urlInvalida('Este archivo ya se subió. Pide otra dirección.');
      }
      throw error;
    }
  }

  /** POST /documents: registra el archivo ya subido. Queda sin_analizar. */
  async registrar(
    datos: DatosNuevoDocumento,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<Documento> {
    const tenantId = empresaDe(sesion);
    // Solo claves que el servidor emitió para esta empresa.
    if (empresaDeClave(datos.clave) !== tenantId) {
      throw ErrorApi.validacion({
        clave: 'Sube el archivo con la dirección que te dimos',
      });
    }
    if (TIPO_DE_EXTENSION[extensionDeClave(datos.clave)] !== datos.tipo) {
      throw ErrorApi.validacion({ tipo: 'No coincide con el archivo subido' });
    }
    // El tamaño que vale es el del archivo guardado, no el declarado.
    const tamano = await this.almacenamiento.medir(datos.clave);
    if (tamano === null) {
      throw ErrorApi.validacion({
        clave: 'El archivo no se terminó de subir. Vuelve a intentarlo.',
      });
    }
    exigirTamano(tamano);

    try {
      const fila = await this.prisma.$transaction(async (tx) => {
        const creado = await tx.documento.create({
          data: {
            tenantId,
            nombre: datos.nombre,
            tipo: datos.tipo,
            tamano,
            clave: datos.clave,
            casoId: datos.casoId,
            subidoPorId: sesion.usuarioId,
          },
          include: CON_PERSONAS,
        });
        await tx.auditoria.createMany({
          data: [
            filaAuditoria({
              tenantId,
              actorId: sesion.usuarioId,
              accion: 'documento.registrar',
              entidad: { tipo: 'documento', id: creado.id },
              contexto,
              // Sin el nombre: puede ser el de un cliente.
              detalle: { tipo: creado.tipo, tamano, casoId: creado.casoId },
            }),
          ],
        });
        return creado;
      });
      return aDocumento(fila);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw ErrorApi.validacion({ clave: 'Este archivo ya está registrado' });
      }
      throw error;
    }
  }

  /** GET /documents: lo más nuevo primero, de la empresa o de un caso. */
  async listar(
    filtro: FiltroDocumentos,
    sesion: SesionActual,
  ): Promise<DocumentoResumen[]> {
    const filas = await this.prisma.documento.findMany({
      where: {
        tenantId: empresaDe(sesion),
        ...(filtro.casoId && { casoId: filtro.casoId }),
        ...(filtro.estado && { estado: filtro.estado }),
      },
      include: CON_PERSONAS,
      orderBy: [{ creadoEn: 'desc' }, { id: 'desc' }],
      take: MAX_LISTA_DOCUMENTOS,
    });
    return filas.map(aResumen);
  }

  /** GET /documents/:id */
  async detalle(id: string, sesion: SesionActual): Promise<Documento> {
    return aDocumento(await this.buscar(id, sesion));
  }

  /**
   * POST /documents/:id/analyze: lee el archivo guardado (PDF con texto o
   * DOCX), lo manda a la IA con las mismas reglas que /ia/analizar-documento
   * (límites por minuto, consumo, bitácora) y deja el documento pendiente de
   * revisión. Antes de gastar cuota revisa el tamaño REAL del archivo
   * guardado: más de 10 MB responde 413 sin llamar a la IA.
   */
  async analizar(
    id: string,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<Documento> {
    // Usa la cuota de IA de la empresa: pide lo mismo que /ia.
    await this.exigirPermiso(sesion, 'asistente_ia');
    const documento = await this.buscar(id, sesion);
    if (documento.estado !== 'sin_analizar') throw yaAnalizado();
    if (documento.tipo === 'imagen') {
      throw new ErrorApi(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'TIPO_NO_ANALIZABLE',
        'Todavía no analizamos fotos. Sube el documento en PDF o Word.',
      );
    }

    const tamano = await this.almacenamiento.medir(documento.clave);
    if (tamano === null) throw archivoPerdido();
    exigirTamano(tamano);
    const archivo = await this.almacenamiento.leer(documento.clave);
    if (!archivo) throw archivoPerdido();
    exigirTamano(archivo.length);

    const { texto, paginas }: TextoExtraido =
      documento.tipo === 'pdf'
        ? await extraerTextoPdf(archivo)
        : await extraerTextoDocx(archivo);
    // Lo mismo que acepta /ia/analizar-documento; el resto no se manda.
    const recortado = texto.length > MAXIMOS_IA.documento;
    const analisis = await this.ia.analizarDocumento(
      {
        titulo: documento.nombre.slice(0, 200),
        contenido: texto.slice(0, MAXIMOS_IA.documento),
      },
      sesion,
      contexto,
    );

    const tenantId = empresaDe(sesion);
    await this.prisma.$transaction(async (tx) => {
      // Solo si sigue sin analizar: dos análisis a la vez no se pisan.
      const { count } = await tx.documento.updateMany({
        where: { id, tenantId, estado: 'sin_analizar' },
        data: {
          estado: 'pendiente',
          paginas,
          resumen: analisis.resumen,
          datos: datosDelAnalisis(analisis),
          analisis: {
            riesgos: analisis.riesgos,
            recomendaciones: analisis.recomendaciones,
          },
          analizadoEn: new Date(),
        },
      });
      if (count === 0) throw yaAnalizado();
      await tx.auditoria.createMany({
        data: [
          filaAuditoria({
            tenantId,
            actorId: sesion.usuarioId,
            accion: 'documento.analizar',
            entidad: { tipo: 'documento', id },
            contexto,
            // Solo cifras: ni el texto ni lo que extrajo la IA.
            detalle: {
              tipo: documento.tipo,
              tamano,
              paginas,
              caracteres: texto.length,
              recortado,
              tokensUsados: analisis.tokensUsados,
            },
          }),
        ],
      });
    });
    return this.detalle(id, sesion);
  }

  /**
   * PATCH /documents/:id/review: un abogado aprueba (o corrige) lo que
   * extrajo la IA. El guard pide "Aprobar respuestas IA" (solo
   * Administrador y Abogado/a); aquí, además, Documentos en "editar".
   */
  async revisar(
    id: string,
    datos: DatosRevision,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<Documento> {
    await this.exigirPermiso(sesion, 'documentos');
    const documento = await this.buscar(id, sesion);
    if (documento.estado === 'sin_analizar') {
      throw new ErrorApi(
        HttpStatus.CONFLICT,
        'SIN_ANALIZAR',
        'Primero analiza el documento con la IA.',
      );
    }
    const actuales = datosDe(documento);
    const claves = new Set(actuales.map((d) => d.clave));
    const corregidos = new Map<string, string>();
    datos.datos.forEach((dato, i) => {
      if (!claves.has(dato.clave)) {
        throw ErrorApi.validacion({
          [`datos.${i}.clave`]: 'Ese dato no está en el documento',
        });
      }
      corregidos.set(dato.clave, dato.valor);
    });
    const nuevos = actuales.map((d) => ({
      ...d,
      valor: corregidos.get(d.clave) ?? d.valor,
    }));
    const cambiados = actuales.filter(
      (d, i) => d.valor !== nuevos[i].valor,
    ).length;

    const tenantId = empresaDe(sesion);
    await this.prisma.$transaction(async (tx) => {
      await tx.documento.updateMany({
        where: { id, tenantId },
        data: {
          estado: 'analizado',
          datos: nuevos,
          revisadoPorId: sesion.usuarioId,
          revisadoEn: new Date(),
          ...(datos.casoId !== undefined && { casoId: datos.casoId }),
        },
      });
      await tx.auditoria.createMany({
        data: [
          filaAuditoria({
            tenantId,
            actorId: sesion.usuarioId,
            accion: 'documento.revisar',
            entidad: { tipo: 'documento', id },
            contexto,
            detalle: {
              estadoAnterior: documento.estado,
              corregidos: cambiados,
              casoId:
                datos.casoId === undefined ? documento.casoId : datos.casoId,
            },
          }),
        ],
      });
    });
    return this.detalle(id, sesion);
  }

  /** De la empresa del token; si no, 404 (igual que uno que no existe). */
  private async buscar(
    id: string,
    sesion: SesionActual,
  ): Promise<FilaDocumento> {
    const fila = await this.prisma.documento.findFirst({
      where: { id, tenantId: empresaDe(sesion) },
      include: CON_PERSONAS,
    });
    if (!fila) throw noEncontrado();
    return fila;
  }

  /** 403 SIN_PERMISO si el rol no tiene el módulo en "editar". */
  private async exigirPermiso(
    sesion: SesionActual,
    modulo: ModuloClave,
  ): Promise<void> {
    const membresia = await this.permisos.obtener(
      empresaDe(sesion),
      sesion.usuarioId,
    );
    if (!alcanzaNivel(membresia?.permisos[modulo] ?? 'ninguno', 'editar')) {
      throw new ErrorApi(
        HttpStatus.FORBIDDEN,
        'SIN_PERMISO',
        'No tienes permiso para hacer esto.',
      );
    }
  }
}

function empresaDe(sesion: SesionActual): string {
  if (!sesion.empresaId) {
    throw new Error('Documentos: ruta sin empresa en el token');
  }
  return sesion.empresaId;
}

function extensionDeClave(clave: string): ExtensionDocumento {
  return clave.slice(clave.lastIndexOf('.') + 1) as ExtensionDocumento;
}

const yaAnalizado = () =>
  new ErrorApi(
    HttpStatus.CONFLICT,
    'YA_ANALIZADO',
    'Este documento ya se analizó.',
  );

const archivoPerdido = () =>
  new ErrorApi(
    HttpStatus.UNPROCESSABLE_ENTITY,
    'ARCHIVO_ILEGIBLE',
    'No encontramos el archivo guardado. Vuelve a subirlo.',
  );

const recortar = (texto: string, maximo: number) =>
  texto.trim().slice(0, maximo);

/**
 * Lo que la IA extrajo, como datos editables: partes (rol → nombre) y fechas
 * clave (descripción → fecha). Sin valores vacíos.
 */
export function datosDelAnalisis(
  analisis: Pick<RespuestaAnalisis, 'partes' | 'fechasClave'>,
): DatoExtraido[] {
  const partes = analisis.partes
    .filter((p) => p.nombre.trim())
    .map((p, i) => ({
      clave: `parte_${i + 1}`,
      titulo: recortar(p.rol, 200) || 'Parte',
      valor: recortar(p.nombre, 2_000),
    }));
  const fechas = analisis.fechasClave
    .filter((f) => f.fecha.trim())
    .map((f, i) => ({
      clave: `fecha_${i + 1}`,
      titulo: recortar(f.descripcion, 200) || 'Fecha',
      valor: recortar(f.fecha, 2_000),
    }));
  return [...partes, ...fechas];
}

const persona = (p: FilaDocumento['subidoPor']) =>
  p ? { id: p.id, nombre: p.nombreVisible ?? p.nombre } : null;

const datosDe = (fila: FilaDocumento): DatoExtraido[] =>
  Array.isArray(fila.datos) ? (fila.datos as DatoExtraido[]) : [];

function aResumen(fila: FilaDocumento): DocumentoResumen {
  return {
    id: fila.id,
    nombre: fila.nombre,
    tipo: fila.tipo,
    tamano: fila.tamano,
    paginas: fila.paginas,
    casoId: fila.casoId,
    estado: fila.estado,
    subidoPor: persona(fila.subidoPor),
    subidoEn: fila.creadoEn.toISOString(),
  };
}

function aDocumento(fila: FilaDocumento): Documento {
  const analisis = (fila.analisis ?? {}) as Partial<
    Pick<RespuestaAnalisis, 'riesgos' | 'recomendaciones'>
  >;
  return {
    ...aResumen(fila),
    resumen: fila.resumen,
    datos: datosDe(fila),
    riesgos: analisis.riesgos ?? [],
    recomendaciones: analisis.recomendaciones ?? [],
    advertenciaLegal: fila.resumen ? ADVERTENCIA_LEGAL : null,
    analizadoEn: fila.analizadoEn?.toISOString() ?? null,
    revisadoPor: persona(fila.revisadoPor),
    revisadoEn: fila.revisadoEn?.toISOString() ?? null,
  };
}
