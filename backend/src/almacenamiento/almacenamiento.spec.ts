import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validarEntorno } from '../config/entorno';
import { crearAlmacenamiento } from './almacenamiento.module';
import { AlmacenamientoLocal, AlmacenamientoMemoria } from './almacenamientos';
import {
  CLAVE_AVATAR,
  CLAVE_VALIDA,
  claveAvatar,
  claveDocumento,
  rutaPublica,
} from './claves';
import {
  JPEG,
  PNG,
  tipoDeImagen,
  tipoPorExtension,
  WEBP,
} from './firma-imagen';

const USUARIO = '8f1c2d7a-3b4e-4f6a-9c1d-2e3f4a5b6c7d';

// Primeros bytes reales de cada formato, con relleno.
const IMAGENES = {
  jpeg: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0, 0, 0]),
  png: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0]),
  webp: Buffer.concat([
    Buffer.from('RIFF'),
    Buffer.from([0x24, 0, 0, 0]),
    Buffer.from('WEBPVP8 '),
    Buffer.alloc(8),
  ]),
};

const BASE = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  JWT_SECRETO: 'x'.repeat(32),
  VERSION_TERMINOS: '1.0',
  VERSION_PRIVACIDAD: '1.0',
};

describe('Firma de imágenes (magic bytes)', () => {
  it.each([
    ['jpeg', JPEG],
    ['png', PNG],
    ['webp', WEBP],
  ] as const)('reconoce %s por sus bytes', (nombre, tipo) => {
    expect(tipoDeImagen(IMAGENES[nombre])).toBe(tipo);
  });

  it.each([
    ['un ejecutable de Windows renombrado', Buffer.from('MZ\x90\x00\x03\x00')],
    ['un ELF de Linux', Buffer.from('\x7fELF\x02\x01\x01')],
    ['un script', Buffer.from('#!/bin/sh\nrm -rf /\n')],
    ['HTML', Buffer.from('<html><script>alert(1)</script>')],
    ['un PDF', Buffer.from('%PDF-1.7\n')],
    ['un GIF', Buffer.from('GIF89a\x01\x00')],
    [
      'un WAV (también es RIFF)',
      Buffer.concat([
        Buffer.from('RIFF'),
        Buffer.alloc(4),
        Buffer.from('WAVEfmt '),
      ]),
    ],
    ['un archivo vacío', Buffer.alloc(0)],
    ['un JPEG cortado (2 bytes)', Buffer.from([0xff, 0xd8])],
  ])('rechaza %s', (_nombre, datos) => {
    expect(tipoDeImagen(datos)).toBeNull();
  });

  it('el Content-Type al servir sale de la extensión de la clave', () => {
    expect(tipoPorExtension('avatares/a/b.webp')).toBe(WEBP);
    expect(tipoPorExtension('avatares/a/b.html')).toBeNull();
  });
});

describe('Claves de archivo', () => {
  it('la clave la arma el servidor: carpeta, persona y un UUID nuevo', () => {
    const una = claveAvatar(USUARIO, JPEG);
    const otra = claveAvatar(USUARIO, JPEG);
    expect(una).toMatch(CLAVE_AVATAR);
    expect(una.startsWith(`avatares/${USUARIO}/`)).toBe(true);
    expect(una.endsWith('.jpg')).toBe(true);
    expect(una).not.toBe(otra);
    expect(rutaPublica(una)).toBe(`/archivos/${una}`);
  });

  it.each([
    `avatares/${USUARIO}/../../etc/passwd`,
    `avatares/${USUARIO}/..%2f..%2fsecreto.jpg`,
    `avatares/../${USUARIO}/0b6c3b1e-8a43-4c1e-9f6e-2f5d1c7a9b10.jpg`,
    `/etc/avatares/${USUARIO}/0b6c3b1e-8a43-4c1e-9f6e-2f5d1c7a9b10.jpg`,
    `avatares/${USUARIO}/0b6c3b1e-8a43-4c1e-9f6e-2f5d1c7a9b10.html`,
    `avatares/${USUARIO}/foto.jpg`,
  ])('rechaza la clave %s', (clave) => {
    expect(CLAVE_VALIDA.test(clave)).toBe(false);
  });
});

describe('Almacenamiento local', () => {
  let carpeta: string;
  let local: AlmacenamientoLocal;

  beforeEach(async () => {
    carpeta = await mkdtemp(join(tmpdir(), 'leggal-archivos-'));
    local = new AlmacenamientoLocal(carpeta);
  });
  afterEach(() => rm(carpeta, { recursive: true, force: true }));

  it('guarda, lee y borra dentro de su carpeta', async () => {
    const clave = claveAvatar(USUARIO, PNG);
    await local.guardar(clave, IMAGENES.png);
    expect(await readFile(join(carpeta, clave))).toEqual(IMAGENES.png);
    expect(await local.leer(clave)).toEqual(IMAGENES.png);
    await local.borrar(clave);
    expect(await local.leer(clave)).toBeNull();
    // Borrar dos veces no falla.
    await expect(local.borrar(clave)).resolves.toBeUndefined();
  });

  it('nunca pisa un archivo que ya existe', async () => {
    const clave = claveAvatar(USUARIO, PNG);
    await local.guardar(clave, IMAGENES.png);
    await expect(local.guardar(clave, IMAGENES.jpeg)).rejects.toThrow();
    expect(await local.leer(clave)).toEqual(IMAGENES.png);
  });

  it('documentos: mide los bytes guardados sin leerlos; uno que no existe da null; no pisa (EEXIST)', async () => {
    const clave = claveDocumento(USUARIO, 'pdf');
    expect(await local.medir(clave)).toBeNull();
    await local.guardar(clave, Buffer.alloc(1234));
    expect(await local.medir(clave)).toBe(1234);
    await expect(local.guardar(clave, Buffer.alloc(1))).rejects.toMatchObject({
      code: 'EEXIST',
    });
    expect(await local.medir(clave)).toBe(1234);
  });

  it('una clave con "../" no toca el disco', async () => {
    await expect(
      local.guardar('avatares/../../fuera.jpg', IMAGENES.jpeg),
    ).rejects.toThrow('Clave de archivo inválida');
    await expect(local.leer('../../etc/passwd')).rejects.toThrow();
    expect(await readdir(carpeta)).toEqual([]);
  });
});

describe('Elección del almacenamiento', () => {
  it('local por defecto, memoria para las pruebas', () => {
    expect(crearAlmacenamiento(validarEntorno(BASE))).toBeInstanceOf(
      AlmacenamientoLocal,
    );
    expect(
      crearAlmacenamiento(
        validarEntorno({ ...BASE, ALMACENAMIENTO_TRANSPORTE: 'memoria' }),
      ),
    ).toBeInstanceOf(AlmacenamientoMemoria);
  });

  it('en producción no arranca con memoria: las fotos se perderían', () => {
    expect(() =>
      validarEntorno({
        ...BASE,
        NODE_ENV: 'production',
        RESEND_API_KEY: 're_x',
        ALMACENAMIENTO_TRANSPORTE: 'memoria',
      }),
    ).toThrow('ALMACENAMIENTO_TRANSPORTE: memoria no sirve en producción');
  });
});

describe('Almacenamiento en memoria (pruebas)', () => {
  it('como el disco: mide y no pisa un archivo que ya existe (EEXIST)', async () => {
    const memoria = new AlmacenamientoMemoria();
    const clave = claveDocumento(USUARIO, 'docx');
    expect(await memoria.medir(clave)).toBeNull();
    await memoria.guardar(clave, Buffer.alloc(10));
    expect(await memoria.medir(clave)).toBe(10);
    await expect(memoria.guardar(clave, Buffer.alloc(1))).rejects.toMatchObject(
      {
        code: 'EEXIST',
      },
    );
  });
});
