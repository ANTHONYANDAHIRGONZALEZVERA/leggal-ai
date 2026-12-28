import { Readable } from 'node:stream';
import type { Request } from 'express';
import {
  CLAVE_VALIDA,
  claveDocumento,
  empresaDeClave,
} from '../almacenamiento/claves';
import { datosDelAnalisis } from './documentos.service';
import {
  esquemaNuevoDocumento,
  esquemaPedidoSubida,
  esquemaRevision,
} from './esquemas';
import {
  exigirTamano,
  extensionPara,
  firmaCoincide,
  MAX_BYTES_DOCUMENTO_IA,
} from './limites';
import { leerCuerpo } from './subida.controller';
import {
  firmarSubida,
  llaveSubidas,
  VIDA_URL_SUBIDA_MS,
  verificarSubida,
} from './url-firmada';

const EMPRESA = '33333333-3333-4333-8333-333333333333';

describe('Documentos: tope de 10 MB', () => {
  it('la constante es exactamente 10 * 1024 * 1024 bytes', () => {
    expect(MAX_BYTES_DOCUMENTO_IA).toBe(10_485_760);
  });

  it('exactamente 10 MB pasa', () => {
    expect(() => exigirTamano(MAX_BYTES_DOCUMENTO_IA)).not.toThrow();
  });

  it('10 MB + 1 byte: 413 ARCHIVO_MUY_GRANDE con campos.tamano', () => {
    let error: unknown;
    try {
      exigirTamano(MAX_BYTES_DOCUMENTO_IA + 1);
    } catch (e) {
      error = e;
    }
    expect(error).toMatchObject({
      codigo: 'ARCHIVO_MUY_GRANDE',
      message: 'El archivo supera el límite de 10 MB para análisis con IA.',
      campos: { tamano: 'Máximo 10 MB' },
    });
    expect((error as { getStatus(): number }).getStatus()).toBe(413);
  });
});

describe('Documentos: tipos y firma del archivo', () => {
  it('extensión: pdf y docx por el tipo; imagen por el nombre (jpg, jpeg o png)', () => {
    expect(extensionPara('pdf', 'x.loquesea')).toBe('pdf');
    expect(extensionPara('docx', 'x')).toBe('docx');
    expect(extensionPara('imagen', 'Foto.JPEG')).toBe('jpg');
    expect(extensionPara('imagen', 'foto.jpg')).toBe('jpg');
    expect(extensionPara('imagen', 'foto.png')).toBe('png');
    expect(extensionPara('imagen', 'foto.gif')).toBeNull();
    expect(extensionPara('imagen', 'sin-extension')).toBeNull();
  });

  it('la firma manda, no el nombre', () => {
    const pdf = Buffer.from('%PDF-1.7\n');
    const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14]);
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(firmaCoincide('pdf', pdf)).toBe(true);
    expect(firmaCoincide('pdf', zip)).toBe(false);
    expect(firmaCoincide('docx', zip)).toBe(true);
    expect(firmaCoincide('docx', pdf)).toBe(false);
    expect(firmaCoincide('jpg', jpg)).toBe(true);
    expect(firmaCoincide('png', jpg)).toBe(false);
    expect(firmaCoincide('png', png)).toBe(true);
    expect(firmaCoincide('pdf', Buffer.from('MZ ejecutable'))).toBe(false);
  });

  it('claves de documento: por empresa, aceptadas por el almacenamiento y sin rutas raras', () => {
    const clave = claveDocumento(EMPRESA, 'pdf');
    expect(clave).toMatch(
      new RegExp(`^documentos/${EMPRESA}/[0-9a-f-]{36}\\.pdf$`),
    );
    expect(CLAVE_VALIDA.test(clave)).toBe(true);
    expect(empresaDeClave(clave)).toBe(EMPRESA);
    expect(empresaDeClave(`documentos/${EMPRESA}/../x.pdf`)).toBeNull();
    expect(CLAVE_VALIDA.test(`documentos/${EMPRESA}/../../etc.pdf`)).toBe(
      false,
    );
    expect(empresaDeClave('avatares/a/b.jpg')).toBeNull();
  });
});

describe('Documentos: URL de subida firmada', () => {
  const llave = llaveSubidas(
    'secreto-solo-para-pruebas-automaticas-0123456789',
  );
  const permiso = {
    clave: claveDocumento(EMPRESA, 'pdf'),
    tamano: 1234,
    vence: 1_000_000 + VIDA_URL_SUBIDA_MS,
  };

  it('vale con su firma hasta que vence; vencida no', () => {
    const token = firmarSubida(llave, permiso);
    expect(verificarSubida(llave, token, 1_000_000)).toEqual(permiso);
    expect(verificarSubida(llave, token, permiso.vence)).toBeNull();
  });

  it('alterada (más bytes u otra clave), con otra llave o mal formada: null', () => {
    const token = firmarSubida(llave, permiso);
    const [, firma] = token.split('.');
    const otraCarga = Buffer.from(
      JSON.stringify({
        c: permiso.clave,
        n: MAX_BYTES_DOCUMENTO_IA,
        e: permiso.vence,
      }),
    ).toString('base64url');
    expect(
      verificarSubida(llave, `${otraCarga}.${firma}`, 1_000_000),
    ).toBeNull();
    expect(
      verificarSubida(
        llaveSubidas('otra-llave-de-al-menos-32-caracteres!!'),
        token,
        1_000_000,
      ),
    ).toBeNull();
    for (const malo of ['', 'a', 'a.b', `${token}.extra`, 'no-base64.###']) {
      expect(verificarSubida(llave, malo, 1_000_000)).toBeNull();
    }
  });

  it('la llave de subidas no es JWT_SECRETO', () => {
    expect(llave.toString('utf8')).not.toContain('secreto-solo-para-pruebas');
  });
});

describe('Documentos: leer el cuerpo de la subida', () => {
  const peticion = (...partes: Buffer[]) =>
    Readable.from(partes) as unknown as Request;

  it('exactamente el máximo pasa, entero', async () => {
    const datos = await leerCuerpo(
      peticion(Buffer.alloc(6, 1), Buffer.alloc(4, 2)),
      10,
    );
    expect(datos).toHaveLength(10);
  });

  it('un byte de más: 413 ARCHIVO_MUY_GRANDE', async () => {
    await expect(
      leerCuerpo(peticion(Buffer.alloc(6), Buffer.alloc(5)), 10),
    ).rejects.toMatchObject({ codigo: 'ARCHIVO_MUY_GRANDE' });
  });
});

describe('Documentos: esquemas', () => {
  it('pedido de subida: el tope no es 400 (lo decide el servicio con 413)', () => {
    expect(
      esquemaPedidoSubida.safeParse({
        nombre: 'a.pdf',
        tipo: 'pdf',
        tamano: MAX_BYTES_DOCUMENTO_IA + 1,
      }).success,
    ).toBe(true);
    for (const malo of [
      { nombre: 'a.pdf', tipo: 'pdf', tamano: 0 },
      { nombre: 'a.pdf', tipo: 'pdf', tamano: 1.5 },
      { nombre: '', tipo: 'pdf', tamano: 1 },
      { nombre: 'a.exe', tipo: 'exe', tamano: 1 },
      { nombre: 'a.pdf', tipo: 'pdf', tamano: 1, tenantId: EMPRESA },
    ]) {
      expect(esquemaPedidoSubida.safeParse(malo).success).toBe(false);
    }
  });

  it('nuevo documento: casoId opcional (null por defecto)', () => {
    expect(
      esquemaNuevoDocumento.parse({
        nombre: 'a.pdf',
        tipo: 'pdf',
        tamano: 1,
        clave: 'x',
      }).casoId,
    ).toBeNull();
  });

  it('revisión: ningún valor vacío; casoId sin mandar no cambia', () => {
    expect(
      esquemaRevision.safeParse({ datos: [{ clave: 'parte_1', valor: '  ' }] })
        .success,
    ).toBe(false);
    expect(esquemaRevision.parse({ datos: [] }).casoId).toBeUndefined();
    expect(
      esquemaRevision.parse({ datos: [], casoId: null }).casoId,
    ).toBeNull();
  });
});

describe('Documentos: datos editables desde el análisis', () => {
  it('partes y fechas con clave, título y valor; sin valores vacíos', () => {
    expect(
      datosDelAnalisis({
        partes: [
          { nombre: 'María Pérez', rol: 'Arrendadora' },
          { nombre: '  ', rol: 'Testigo' },
          { nombre: 'Juan López', rol: '' },
        ],
        fechasClave: [{ fecha: '2027-01-01', descripcion: 'Inicio del plazo' }],
      }),
    ).toEqual([
      { clave: 'parte_1', titulo: 'Arrendadora', valor: 'María Pérez' },
      { clave: 'parte_2', titulo: 'Parte', valor: 'Juan López' },
      { clave: 'fecha_1', titulo: 'Inicio del plazo', valor: '2027-01-01' },
    ]);
  });
});
