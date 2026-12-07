import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './../src/generated/prisma/client';

// Cliente de PostgreSQL **sin** RLS, solo para las pruebas: preparar datos,
// revisar lo que quedó en la base y limpiar al final. Entra con el usuario de
// DATABASE_URL tal cual (en Docker, el superusuario dueño de las tablas), sin
// pasar al rol leggal_api como hace PrismaService. Así una prueba puede ver
// las filas de todas las empresas, y lo que pruebe la API sigue pasando por
// RLS como en producción.

let cliente: PrismaClient | null = null;

export function bdAdmin(): PrismaClient {
  cliente ??= new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  return cliente;
}

// Cada archivo de pruebas tiene su propia copia de este módulo: se cierra al
// terminar el archivo para no dejar conexiones abiertas.
afterAll(async () => {
  await cliente?.$disconnect();
  cliente = null;
});
