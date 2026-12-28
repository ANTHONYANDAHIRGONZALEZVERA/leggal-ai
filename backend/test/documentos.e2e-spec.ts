import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ALMACENAMIENTO,
  type AlmacenamientoMemoria,
} from './../src/almacenamiento/almacenamientos';
import { MAX_BYTES_DOCUMENTO_IA } from './../src/documentos/limites';
import { PROVEEDOR_IA, type ProveedorIa } from './../src/ia/proveedor-ia';
import { AyudasEmpresa, type Empresa, type Sesion } from './ayudas-empresa';

// Documentos (docs/api/documentos.md): subida con URL firmada, registro,
// lista, detalle, análisis con IA (PDF con texto y DOCX) y revisión, con el
// tope de 10 MB y el aislamiento entre empresas. Archivos en memoria
// (ALMACENAMIENTO_TRANSPORTE=memoria) e IA simulada (IA_MOCK=true).

const DOMINIO = '@pruebas-documentos.leggal.test';
const archivo = (nombre: string) =>
  readFileSync(join(__dirname, 'archivos', nombre));
const PDF = archivo('contrato.pdf');
const DOCX = archivo('demanda.docx');
const PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
]);
const MIME_DOCX =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** Un archivo del tamaño pedido que empieza como un PDF. */
const pdfDe = (bytes: number) => {
  const datos = Buffer.alloc(bytes, 0x20);
  datos.write('%PDF-1.4\n');
  return datos;
};

describe('Documentos (e2e)', () => {
  let a: AyudasEmpresa;
  let empresaA: Empresa;
  let empresaB: Empresa;
  let abogadaA: Sesion;
  let asistenteA: Sesion;
  let contadorA: Sesion;
  let archivos: AlmacenamientoMemoria;
  let proveedor: ProveedorIa;

  beforeAll(async () => {
    a = await AyudasEmpresa.iniciar(DOMINIO);
    empresaA = await a.empresaNueva('Estudio A (documentos)');
    empresaB = await a.empresaNueva('Estudio B (documentos)');
    abogadaA = await a.miembroCon(empresaA, 'abogado', 'Abogada de A');
    asistenteA = await a.miembroCon(
      empresaA,
      'asistente_legal',
      'Asistente de A',
    );
    contadorA = await a.miembroCon(empresaA, 'contador', 'Contador de A');
    archivos = a.app.get<AlmacenamientoMemoria>(ALMACENAMIENTO);
    proveedor = a.app.get<ProveedorIa>(PROVEEDOR_IA);
  });
  afterAll(() => a.limpiarYCerrar());
  afterEach(() => jest.restoreAllMocks());

  const pedirUrl = (token: string, cuerpo: object) =>
    a.con(a.http().post('/documents/upload-url'), token).send(cuerpo);
  const ruta = (url: string) => new URL(url).pathname;
  const subirA = (url: string, datos: Buffer, tipo = 'application/pdf') =>
    a.http().put(ruta(url)).set('Content-Type', tipo).send(datos);
  const registrar = (token: string, cuerpo: object) =>
    a.con(a.http().post('/documents'), token).send(cuerpo);
  const analizar = (token: string, id: string) =>
    a.con(a.http().post(`/documents/${id}/analyze`), token);
  const revisar = (token: string, id: string, cuerpo: object) =>
    a.con(a.http().patch(`/documents/${id}/review`), token).send(cuerpo);
  const ver = (token: string, id: string) =>
    a.con(a.http().get(`/documents/${id}`), token);

  /** Los tres pasos; devuelve el documento registrado. */
  async function subir(
    sesion: Sesion,
    datos: Buffer,
    nombre = 'Contrato.pdf',
    tipo: 'pdf' | 'docx' | 'imagen' = 'pdf',
    mime = 'application/pdf',
  ) {
    const { body: url } = await pedirUrl(sesion.tokenAcceso, {
      nombre,
      tipo,
      tamano: datos.length,
    }).expect(200);
    await subirA(url.url, datos, mime).expect(204);
    const { body } = await registrar(sesion.tokenAcceso, {
      nombre,
      tipo,
      tamano: datos.length,
      clave: url.clave,
    }).expect(201);
    return body.documento as { id: string; clave?: string } & Record<
      string,
      unknown
    >;
  }

  describe('tope de 10 MB', () => {
    it('exactamente 10 MB pasa en los tres pasos (URL, subida y registro) y en el chequeo de analyze', async () => {
      const datos = pdfDe(MAX_BYTES_DOCUMENTO_IA);
      const documento = await subir(abogadaA, datos, 'Grande.pdf');
      expect(documento).toMatchObject({
        tamano: MAX_BYTES_DOCUMENTO_IA,
        estado: 'sin_analizar',
      });
      // Pasa el tope; luego no tiene texto real: 422, no 413.
      const { body } = await analizar(
        abogadaA.tokenAcceso,
        documento.id,
      ).expect(422);
      expect(body.codigo).toBe('ARCHIVO_ILEGIBLE');
    });

    it('10 MB + 1 byte al pedir la URL: 413 ARCHIVO_MUY_GRANDE con el cuerpo del contrato', async () => {
      const { body } = await pedirUrl(abogadaA.tokenAcceso, {
        nombre: 'Enorme.pdf',
        tipo: 'pdf',
        tamano: MAX_BYTES_DOCUMENTO_IA + 1,
      }).expect(413);
      expect(body).toEqual({
        codigo: 'ARCHIVO_MUY_GRANDE',
        mensaje: 'El archivo supera el límite de 10 MB para análisis con IA.',
        campos: { tamano: 'Máximo 10 MB' },
      });
    });

    it('subir más bytes que los declarados: 413 y no se guarda nada', async () => {
      const { body: url } = await pedirUrl(abogadaA.tokenAcceso, {
        nombre: 'a.pdf',
        tipo: 'pdf',
        tamano: 20,
      }).expect(200);
      expect(url.tamanoMaximo).toBe(20);
      const { body } = await subirA(url.url, pdfDe(21)).expect(413);
      expect(body.codigo).toBe('ARCHIVO_MUY_GRANDE');
      expect(archivos.archivos.has(url.clave)).toBe(false);
    });

    it('analyze de un documento cuyo archivo guardado pasa de 10 MB: 413 sin llamar a la IA ni gastar cuota', async () => {
      const documento = await subir(abogadaA, PDF);
      const fila = await a.prisma.documento.findUniqueOrThrow({
        where: { id: documento.id },
      });
      // Como si se hubiera subido con otro tamaño (o fuera un archivo viejo).
      archivos.archivos.set(fila.clave, pdfDe(MAX_BYTES_DOCUMENTO_IA + 1));
      const llamada = jest.spyOn(proveedor, 'completar');
      const consumosAntes = await a.prisma.consumoIa.count({
        where: { tenantId: empresaA.id },
      });

      const { body } = await analizar(
        abogadaA.tokenAcceso,
        documento.id,
      ).expect(413);
      expect(body).toEqual({
        codigo: 'ARCHIVO_MUY_GRANDE',
        mensaje: 'El archivo supera el límite de 10 MB para análisis con IA.',
        campos: { tamano: 'Máximo 10 MB' },
      });
      expect(llamada).not.toHaveBeenCalled();
      expect(
        await a.prisma.consumoIa.count({ where: { tenantId: empresaA.id } }),
      ).toBe(consumosAntes);
      expect(
        (await ver(abogadaA.tokenAcceso, documento.id).expect(200)).body
          .documento.estado,
      ).toBe('sin_analizar');
    });
  });

  describe('subida con URL firmada', () => {
    it('la URL es absoluta, dura 10 minutos y trae el Content-Type', async () => {
      const { body } = await pedirUrl(abogadaA.tokenAcceso, {
        nombre: 'Escrito.docx',
        tipo: 'docx',
        tamano: DOCX.length,
      }).expect(200);
      expect(body.url).toMatch(
        /^http:\/\/[^/]+\/documents\/upload\/[\w-]+\.[\w-]+$/,
      );
      expect(body.clave).toMatch(
        new RegExp(`^documentos/${empresaA.id}/[0-9a-f-]{36}\\.docx$`),
      );
      expect(body.cabeceras).toEqual({ 'Content-Type': MIME_DOCX });
      const vida = new Date(body.venceEn).getTime() - Date.now();
      expect(vida).toBeGreaterThan(9 * 60_000);
      expect(vida).toBeLessThanOrEqual(10 * 60_000);
    });

    it('URL alterada: 403; una URL sirve una sola vez: 403', async () => {
      const { body: url } = await pedirUrl(abogadaA.tokenAcceso, {
        nombre: 'a.pdf',
        tipo: 'pdf',
        tamano: PDF.length,
      }).expect(200);
      const alterada = url.url.replace(/.$/, (c: string) =>
        c === 'A' ? 'B' : 'A',
      );
      expect((await subirA(alterada, PDF).expect(403)).body.codigo).toBe(
        'URL_SUBIDA_INVALIDA',
      );
      await subirA(url.url, PDF).expect(204);
      expect((await subirA(url.url, PDF).expect(403)).body.codigo).toBe(
        'URL_SUBIDA_INVALIDA',
      );
    });

    it('la firma del archivo manda: un DOCX con URL de PDF es 400; vacío es 400; JSON es 400', async () => {
      const pedir = () =>
        pedirUrl(abogadaA.tokenAcceso, {
          nombre: 'a.pdf',
          tipo: 'pdf',
          tamano: DOCX.length,
        }).expect(200);
      const { body: uno } = await pedir();
      const { body: docx } = await subirA(uno.url, DOCX).expect(400);
      expect(docx).toMatchObject({
        codigo: 'VALIDACION',
        campos: { archivo: 'El archivo no es un PDF' },
      });
      const { body: dos } = await pedir();
      await subirA(dos.url, Buffer.alloc(0)).expect(400);
      const { body: tres } = await pedir();
      await a.http().put(ruta(tres.url)).send({ archivo: 'no' }).expect(400);
    });

    it('imagen que no es JPG ni PNG: 400 en nombre; tipo desconocido: 400', async () => {
      const { body } = await pedirUrl(abogadaA.tokenAcceso, {
        nombre: 'foto.gif',
        tipo: 'imagen',
        tamano: 10,
      }).expect(400);
      expect(body.campos).toEqual({
        nombre: 'La imagen tiene que ser JPG o PNG',
      });
      await pedirUrl(abogadaA.tokenAcceso, {
        nombre: 'a.exe',
        tipo: 'exe',
        tamano: 10,
      }).expect(400);
    });
  });

  describe('registrar, listar y ver', () => {
    it('registra con el tamaño real, queda sin_analizar y deja evento sin el nombre', async () => {
      const documento = await subir(abogadaA, PDF, 'Contrato Pérez.pdf');
      expect(documento).toMatchObject({
        nombre: 'Contrato Pérez.pdf',
        tipo: 'pdf',
        tamano: PDF.length,
        paginas: null,
        casoId: null,
        estado: 'sin_analizar',
        subidoPor: { id: abogadaA.usuario.id, nombre: 'Abogada de A' },
        resumen: null,
        datos: [],
        advertenciaLegal: null,
        revisadoPor: null,
      });
      expect(documento).not.toHaveProperty('clave');
      const [evento] = await a.auditoria('documento.registrar', documento.id);
      expect(evento).toMatchObject({
        tenantId: empresaA.id,
        actorId: abogadaA.usuario.id,
        detalle: expect.objectContaining({ tipo: 'pdf', tamano: PDF.length }),
      });
      expect(JSON.stringify(evento.detalle)).not.toContain('Pérez');
    });

    it('clave de otra empresa, sin subir o ya registrada: 400 en clave; tipo que no coincide: 400', async () => {
      const { body: deB } = await pedirUrl(empresaB.admin.tokenAcceso, {
        nombre: 'b.pdf',
        tipo: 'pdf',
        tamano: PDF.length,
      }).expect(200);
      await subirA(deB.url, PDF).expect(204);
      const cuerpo = (clave: string, tipo = 'pdf') => ({
        nombre: 'x.pdf',
        tipo,
        tamano: PDF.length,
        clave,
      });
      const { body: ajena } = await registrar(
        abogadaA.tokenAcceso,
        cuerpo(deB.clave),
      ).expect(400);
      expect(ajena.campos).toHaveProperty('clave');

      const { body: sinSubir } = await pedirUrl(abogadaA.tokenAcceso, {
        nombre: 'a.pdf',
        tipo: 'pdf',
        tamano: PDF.length,
      }).expect(200);
      const { body: falta } = await registrar(
        abogadaA.tokenAcceso,
        cuerpo(sinSubir.clave),
      ).expect(400);
      expect(falta.campos).toHaveProperty('clave');

      await subirA(sinSubir.url, PDF).expect(204);
      await registrar(
        abogadaA.tokenAcceso,
        cuerpo(sinSubir.clave, 'docx'),
      ).expect(400);
      await registrar(abogadaA.tokenAcceso, cuerpo(sinSubir.clave)).expect(201);
      const { body: repetida } = await registrar(
        abogadaA.tokenAcceso,
        cuerpo(sinSubir.clave),
      ).expect(400);
      expect(repetida.campos).toEqual({
        clave: 'Este archivo ya está registrado',
      });
    });

    it('lista lo más nuevo primero, filtra por caso y estado; nada de otra empresa', async () => {
      const caso = '11111111-1111-4111-8111-111111111111';
      const { body: url } = await pedirUrl(abogadaA.tokenAcceso, {
        nombre: 'Del caso.pdf',
        tipo: 'pdf',
        tamano: PDF.length,
      }).expect(200);
      await subirA(url.url, PDF).expect(204);
      const { body: delCaso } = await registrar(abogadaA.tokenAcceso, {
        nombre: 'Del caso.pdf',
        tipo: 'pdf',
        tamano: PDF.length,
        clave: url.clave,
        casoId: caso,
      }).expect(201);
      await subir(empresaB.admin, PDF, 'Secreto de B.pdf');

      const lista = async (consulta = '') =>
        (
          await a
            .con(a.http().get(`/documents${consulta}`), contadorA.tokenAcceso)
            .expect(200)
        ).body.documentos as { id: string; nombre: string; subidoEn: string }[];
      const todos = await lista();
      expect(todos[0].id).toBe(delCaso.documento.id);
      const fechas = todos.map((d) => d.subidoEn);
      expect([...fechas].sort().reverse()).toEqual(fechas);
      expect(JSON.stringify(todos)).not.toContain('Secreto de B');
      expect((await lista(`?casoId=${caso}`)).map((d) => d.id)).toEqual([
        delCaso.documento.id,
      ]);
      expect(
        (await lista('?estado=analizado')).every(
          (d) => d.id !== delCaso.documento.id,
        ),
      ).toBe(true);
      await a
        .con(a.http().get('/documents?casoId=no'), contadorA.tokenAcceso)
        .expect(400);
    });

    it('permisos: sin token 401; el contador (Documentos en "ver") lee pero no sube', async () => {
      await a.http().get('/documents').expect(401);
      const { body } = await pedirUrl(contadorA.tokenAcceso, {
        nombre: 'a.pdf',
        tipo: 'pdf',
        tamano: 10,
      }).expect(403);
      expect(body.codigo).toBe('SIN_PERMISO');
    });
  });

  describe('analizar y revisar', () => {
    it('PDF: analiza, queda pendiente con datos y páginas; consumo y bitácora sin el texto; dos veces: 409', async () => {
      const documento = await subir(abogadaA, PDF);
      const consumosAntes = await a.prisma.consumoIa.count({
        where: { tenantId: empresaA.id, operacion: 'analizar_documento' },
      });
      const { body } = await analizar(
        abogadaA.tokenAcceso,
        documento.id,
      ).expect(200);
      expect(body.documento).toMatchObject({
        estado: 'pendiente',
        paginas: 2,
        resumen: expect.stringContaining('Resumen simulado'),
        datos: [
          { clave: 'parte_1', titulo: 'Arrendador', valor: 'Parte A' },
          {
            clave: 'fecha_1',
            titulo: 'Vencimiento simulado',
            valor: '2026-01-31',
          },
        ],
        riesgos: [{ descripcion: 'Riesgo simulado', nivel: 'medio' }],
        recomendaciones: ['Recomendación simulada'],
        advertenciaLegal: expect.any(String),
        analizadoEn: expect.any(String),
      });
      expect(
        await a.prisma.consumoIa.count({
          where: { tenantId: empresaA.id, operacion: 'analizar_documento' },
        }),
      ).toBe(consumosAntes + 1);
      const [evento] = await a.auditoria('documento.analizar', documento.id);
      expect(evento.detalle).toMatchObject({
        tipo: 'pdf',
        paginas: 2,
        recortado: false,
      });
      expect(JSON.stringify(evento.detalle)).not.toMatch(/Maria|arrendamiento/);

      const { body: otra } = await analizar(
        abogadaA.tokenAcceso,
        documento.id,
      ).expect(409);
      expect(otra.codigo).toBe('YA_ANALIZADO');
    });

    it('DOCX: analiza sin páginas', async () => {
      const documento = await subir(
        abogadaA,
        DOCX,
        'Demanda.docx',
        'docx',
        MIME_DOCX,
      );
      const { body } = await analizar(
        abogadaA.tokenAcceso,
        documento.id,
      ).expect(200);
      expect(body.documento).toMatchObject({
        estado: 'pendiente',
        paginas: null,
      });
    });

    it('foto: se guarda, pero analizar responde 422 TIPO_NO_ANALIZABLE sin llamar a la IA', async () => {
      const documento = await subir(
        abogadaA,
        PNG,
        'Foto.png',
        'imagen',
        'image/png',
      );
      expect(documento.tipo).toBe('imagen');
      const llamada = jest.spyOn(proveedor, 'completar');
      const { body } = await analizar(
        abogadaA.tokenAcceso,
        documento.id,
      ).expect(422);
      expect(body.codigo).toBe('TIPO_NO_ANALIZABLE');
      expect(llamada).not.toHaveBeenCalled();
    });

    it('analizar pide Asistente IA en "editar" además de Documentos', async () => {
      const empresa = await a.empresaNueva('Estudio C (documentos)');
      const rolId = await a.rolId(empresa.id, 'asistente_legal');
      // Antes de su primera petición: la caché de permisos aún no la tiene.
      await a.prisma.rolPermiso.updateMany({
        where: { rolId, modulo: { clave: 'asistente_ia' } },
        data: { nivel: 'ninguno' },
      });
      const sinIa = await a.miembroCon(empresa, 'asistente_legal');
      const documento = await subir(sinIa, PDF);
      const { body } = await analizar(sinIa.tokenAcceso, documento.id).expect(
        403,
      );
      expect(body.codigo).toBe('SIN_PERMISO');
    });

    it('revisar: 409 sin analizar; pide aprobar_ia; corrige valores, vincula el caso y queda analizado', async () => {
      const documento = await subir(abogadaA, PDF);
      const { body: antes } = await revisar(
        abogadaA.tokenAcceso,
        documento.id,
        {
          datos: [],
        },
      ).expect(409);
      expect(antes.codigo).toBe('SIN_ANALIZAR');
      await analizar(abogadaA.tokenAcceso, documento.id).expect(200);

      // La asistente legal no tiene "Aprobar respuestas IA".
      const { body: sinPermiso } = await revisar(
        asistenteA.tokenAcceso,
        documento.id,
        { datos: [] },
      ).expect(403);
      expect(sinPermiso.codigo).toBe('SIN_PERMISO');

      await revisar(abogadaA.tokenAcceso, documento.id, {
        datos: [{ clave: 'inventado', valor: 'x' }],
      }).expect(400);
      await revisar(abogadaA.tokenAcceso, documento.id, {
        datos: [{ clave: 'parte_1', valor: '' }],
      }).expect(400);

      const caso = '22222222-2222-4222-8222-222222222222';
      const { body } = await revisar(abogadaA.tokenAcceso, documento.id, {
        datos: [{ clave: 'parte_1', valor: 'María Pérez Ruiz' }],
        casoId: caso,
      }).expect(200);
      expect(body.documento).toMatchObject({
        estado: 'analizado',
        casoId: caso,
        datos: [
          { clave: 'parte_1', titulo: 'Arrendador', valor: 'María Pérez Ruiz' },
          {
            clave: 'fecha_1',
            titulo: 'Vencimiento simulado',
            valor: '2026-01-31',
          },
        ],
        revisadoPor: { id: abogadaA.usuario.id },
        revisadoEn: expect.any(String),
      });
      const [evento] = await a.auditoria('documento.revisar', documento.id);
      expect(evento.detalle).toMatchObject({
        estadoAnterior: 'pendiente',
        corregidos: 1,
        casoId: caso,
      });
    });
  });

  describe('aislamiento entre empresas', () => {
    it('otra empresa no ve, no analiza ni revisa un documento ajeno (404) y no cambia nada', async () => {
      const documento = await subir(abogadaA, PDF);
      const token = empresaB.admin.tokenAcceso;
      for (const peticion of [
        ver(token, documento.id),
        analizar(token, documento.id),
        revisar(token, documento.id, { datos: [] }),
      ]) {
        const { body } = await peticion.expect(404);
        expect(body.codigo).toBe('NO_ENCONTRADO');
      }
      await ver(token, 'no-es-un-uuid').expect(404);
      const fila = await a.prisma.documento.findUniqueOrThrow({
        where: { id: documento.id },
      });
      expect(fila.estado).toBe('sin_analizar');
    });
  });
});
