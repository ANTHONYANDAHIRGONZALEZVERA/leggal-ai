import { cargarArchivoEnv } from '../src/config/entorno';

// Variables mínimas para que la app arranque en las pruebas, incluso en CI
// donde no hay archivo .env. Primero se carga el .env local (si existe) para
// respetar la configuración de cada uno, por ejemplo el puerto de PostgreSQL;
// después se completa solo lo que falte. Ninguno de estos valores sirve fuera
// de las pruebas.
cargarArchivoEnv();

const valoresDePrueba: Record<string, string> = {
  DATABASE_URL:
    'postgresql://leggal:cambia_esta_clave@localhost:5432/leggal_ai',
  // Las e2e prueban la caché de permisos con el Redis de docker compose.
  REDIS_URL: 'redis://localhost:6379',
  JWT_SECRETO: 'secreto-solo-para-pruebas-automaticas-0123456789',
  VERSION_TERMINOS: '1.0',
  VERSION_PRIVACIDAD: '1.0',
};

for (const [nombre, valor] of Object.entries(valoresDePrueba)) {
  process.env[nombre] ??= valor;
}

// Este sí se impone sobre el .env: con "resend" en el .env local, las
// pruebas mandarían correos de verdad. En memoria, además, se pueden leer
// los códigos.
process.env.CORREO_TRANSPORTE = 'memoria';

// Lo mismo con los avisos push y los archivos: nada sale del proceso ni queda
// en el disco.
process.env.NOTIFICACIONES_TRANSPORTE = 'memoria';
process.env.ALMACENAMIENTO_TRANSPORTE = 'memoria';

// La IA, con el proveedor simulado: sin red ni cuota, aunque el .env local
// tenga una clave real. La prueba de humo con la clave real (npm run
// test:ia-real) reemplaza el proveedor a propósito.
process.env.IA_MOCK = 'true';

// Todas las e2e salen de 127.0.0.1 y, con Redis, comparten la cuenta del
// límite global: se sube para que no se estorben. test/seguridad-http.e2e-spec.ts
// arma su propia app con un límite bajo.
process.env.LIMITE_PETICIONES_POR_MINUTO = '1000000';
