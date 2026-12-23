import { type Entorno, ENTORNO } from './../src/config/entorno';
import { PROVEEDOR_IA } from './../src/ia/proveedor-ia';
import { crearProveedorIa } from './../src/ia/ia.module';
import { AyudasEmpresa, type Empresa } from './ayudas-empresa';

// Prueba de humo con el proveedor REAL (gasta cuota y necesita red): npm run
// test:ia-real. Usa IA_API_KEY, IA_BASE_URL e IA_MODELO del backend/.env.
// No corre con las e2e ni en el CI. Nunca imprime la clave.

const DOMINIO = '@pruebas-ia-real.leggal.test';

describe('IA real: prueba de humo', () => {
  let a: AyudasEmpresa;
  let empresa: Empresa;
  let modelo: string;

  beforeAll(async () => {
    if (!process.env.IA_API_KEY) {
      throw new Error('Falta IA_API_KEY en backend/.env: esta prueba usa el proveedor real.');
    }
    a = await AyudasEmpresa.iniciar(DOMINIO, (m) =>
      m.overrideProvider(PROVEEDOR_IA).useFactory({
        inject: [ENTORNO],
        factory: (entorno: Entorno) => {
          modelo = entorno.IA_MODELO;
          // El mismo proveedor que elige la app (Gemini nativo con la URL de
          // Google), sin el IA_MOCK que imponen las pruebas.
          return crearProveedorIa({ ...entorno, IA_MOCK: false });
        },
      }),
    );
    empresa = await a.empresaNueva('Estudio humo (IA real)');
  }, 60_000);
  afterAll(() => a?.limpiarYCerrar());

  it('consulta legal corta de Ecuador: responde y el consumo queda en PostgreSQL', async () => {
    const { body, status } = await a
      .con(a.http().post('/ia/consultar'), empresa.admin.tokenAcceso)
      .send({
        consulta:
          '¿Cuál es el término para interponer recurso de apelación de una sentencia en un proceso civil en Ecuador? Responde en dos líneas.',
      });
    if (status !== 200) throw new Error(`HTTP ${status}: ${JSON.stringify(body)}`);
    console.log(`Respuesta (${body.tokensUsados} tokens):\n${String(body.respuesta).slice(0, 600)}`);
    expect(body.respuesta.length).toBeGreaterThan(20);

    const filas = await a.prisma.consumoIa.findMany({ where: { tenantId: empresa.id } });
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ operacion: 'consultar', modelo });
    expect(filas[0].proveedor).not.toBe('simulado');
    expect(filas[0].tokensEntrada + filas[0].tokensSalida).toBe(body.tokensUsados);
    console.log(
      `consumos_ia: proveedor=${filas[0].proveedor} modelo=${filas[0].modelo} entrada=${filas[0].tokensEntrada} salida=${filas[0].tokensSalida} ${filas[0].duracionMs} ms`,
    );
  }, 120_000);

  it('buscarActualizado: Gemini busca en Google y devuelve fuentes web', async () => {
    const { body, status } = await a
      .con(a.http().post('/ia/consultar'), empresa.admin.tokenAcceso)
      .send({
        consulta: '¿Cuál es la remuneración básica unificada vigente en Ecuador? Responde en una línea.',
        buscarActualizado: true,
      });
    if (status !== 200) throw new Error(`HTTP ${status}: ${JSON.stringify(body)}`);
    console.log(`Respuesta web (${body.tokensUsados} tokens):\n${String(body.respuesta).slice(0, 400)}`);
    console.log(`Fuentes: ${JSON.stringify(body.fuentes)}`);
    expect(body.modo).toBe('busqueda_actualizada');
    expect(body.fuentes.length).toBeGreaterThan(0);
    expect(body.fuentes[0]).toMatchObject({ origen: 'web' });
  }, 120_000);

  it('analizar-documento: el modelo devuelve el JSON del contrato', async () => {
    const { body, status } = await a
      .con(a.http().post('/ia/analizar-documento'), empresa.admin.tokenAcceso)
      .send({
        titulo: 'Contrato de arrendamiento',
        tipoDocumento: 'contrato',
        contenido:
          'En Quito, el 2 de enero de 2026, comparecen Ana Torres (arrendadora) y Luis Mora (arrendatario). Se arrienda el departamento 3B por USD 450 mensuales durante un año. El arrendatario entrega una garantía de dos cánones. El contrato termina el 1 de enero de 2027. Cualquier controversia se resolverá en los jueces de Quito.',
      });
    if (status !== 200) throw new Error(`HTTP ${status}: ${JSON.stringify(body)}`);
    expect(body.resumen.length).toBeGreaterThan(10);
    expect(body.partes.length).toBeGreaterThan(0);
    console.log(
      `Análisis: ${body.partes.length} partes, ${body.fechasClave.length} fechas, ${body.riesgos.length} riesgos, ${body.tokensUsados} tokens`,
    );
  }, 180_000);
});
