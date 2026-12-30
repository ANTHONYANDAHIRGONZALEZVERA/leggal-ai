// Seed de la normativa base de Ecuador para el RAG (docs/api/grafos.md,
// "Normativa base"): Constitución, COGEP, Código del Trabajo y LOPDP como
// nodos `norma` de la empresa (sin cliente ni autor). Se puede repetir las
// veces que sea: no duplica nada.
//
//   npm run db:seed:normativa                         todas las empresas
//   npm run db:seed:normativa -- --tenant <uuid>      una sola empresa
//   SEED_TENANT_ID=<uuid> npm run db:seed:normativa   lo mismo, por variable
//
// A diferencia de `npm run db:seed`, escribe con el rol de la API
// (leggal_api), así que RLS revisa cada fila: cada empresa se siembra en su
// propia transacción con su app.tenant_id y nunca toca otra.
import 'dotenv/config';
import {
  clienteConRls,
  empresasDestino,
  sembrarNormativaBase,
  tenantPedido,
} from '../src/grafos/normativa-base/sembrar';

async function principal(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Falta DATABASE_URL (revisa el archivo .env)');
  const tenant = tenantPedido(process.argv.slice(2), process.env);

  const prisma = clienteConRls(url);
  try {
    const empresas = await empresasDestino(prisma, tenant);
    for (const empresa of empresas) {
      // Una transacción por empresa: si una falla, las demás quedan bien.
      const r = await sembrarNormativaBase(prisma, empresa.id);
      console.log(
        `${empresa.nombre}: ${r.creados} normas creadas, ${r.actualizados} actualizadas, ${r.sinCambios} sin cambios, ${r.respetados} propias de la empresa respetadas, ${r.aristasCreadas} relaciones nuevas`,
      );
    }
    const n = empresas.length;
    console.log(
      `Listo: normativa base en ${n} ${n === 1 ? 'empresa' : 'empresas'}`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

principal().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
