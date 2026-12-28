import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { CLAVE_VALIDA } from './claves';

/** Token de inyección del almacenamiento elegido. */
export const ALMACENAMIENTO = Symbol('ALMACENAMIENTO');

/**
 * Dónde viven los archivos subidos. Las claves vienen de claves.ts y se
 * vuelven a validar aquí: es la última barrera antes del disco. Para R2/S3 se
 * agrega otra clase con esta misma forma.
 */
export interface Almacenamiento {
  guardar(clave: string, datos: Buffer): Promise<void>;
  /** null si no existe. */
  leer(clave: string): Promise<Buffer | null>;
  /** Bytes del archivo guardado, sin leerlo; null si no existe. */
  medir(clave: string): Promise<number | null>;
  /** Idempotente: borrar lo que no existe no falla. */
  borrar(clave: string): Promise<void>;
}

function exigirClave(clave: string): void {
  if (!CLAVE_VALIDA.test(clave)) {
    throw new Error('Clave de archivo inválida');
  }
}

/** En una carpeta del disco (ARCHIVOS_CARPETA). */
export class AlmacenamientoLocal implements Almacenamiento {
  private readonly raiz: string;

  constructor(carpeta: string) {
    this.raiz = resolve(carpeta);
  }

  async guardar(clave: string, datos: Buffer): Promise<void> {
    const ruta = this.ruta(clave);
    await mkdir(dirname(ruta), { recursive: true });
    // "wx": nunca pisa un archivo existente (las claves son UUID nuevos).
    await writeFile(ruta, datos, { flag: 'wx' });
  }

  async leer(clave: string): Promise<Buffer | null> {
    try {
      return await readFile(this.ruta(clave));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async medir(clave: string): Promise<number | null> {
    try {
      return (await stat(this.ruta(clave))).size;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async borrar(clave: string): Promise<void> {
    await rm(this.ruta(clave), { force: true });
  }

  /** La clave ya es segura; aun así se confirma que la ruta quede dentro. */
  private ruta(clave: string): string {
    exigirClave(clave);
    const ruta = resolve(this.raiz, clave);
    if (!ruta.startsWith(this.raiz + sep)) {
      throw new Error('Ruta fuera de la carpeta de archivos');
    }
    return ruta;
  }
}

/** Solo pruebas (ALMACENAMIENTO_TRANSPORTE=memoria). */
export class AlmacenamientoMemoria implements Almacenamiento {
  readonly archivos = new Map<string, Buffer>();

  guardar(clave: string, datos: Buffer): Promise<void> {
    exigirClave(clave);
    // Como el disco ("wx"): nunca pisa un archivo que ya existe.
    if (this.archivos.has(clave)) {
      return Promise.reject(
        Object.assign(new Error(`Ya existe: ${clave}`), { code: 'EEXIST' }),
      );
    }
    this.archivos.set(clave, Buffer.from(datos));
    return Promise.resolve();
  }

  leer(clave: string): Promise<Buffer | null> {
    exigirClave(clave);
    return Promise.resolve(this.archivos.get(clave) ?? null);
  }

  medir(clave: string): Promise<number | null> {
    exigirClave(clave);
    return Promise.resolve(this.archivos.get(clave)?.length ?? null);
  }

  borrar(clave: string): Promise<void> {
    exigirClave(clave);
    this.archivos.delete(clave);
    return Promise.resolve();
  }
}
