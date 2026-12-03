import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { montarSwagger } from './swagger';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // CORS solo importa para la versión web de la app (Expo web): Android e iOS
  // no pasan por CORS. Retry-After se expone para que la app lea cuánto
  // esperar en un 429. `origin: true` acepta cualquier origen: sirve para
  // desarrollo; en producción hay que limitarlo a los dominios de la app (B12).
  app.enableCors({
    origin: true,
    credentials: true,
    exposedHeaders: ['Retry-After'],
  });

  // montarSwagger ya se niega en producción; este if es una segunda barrera.
  if (process.env.NODE_ENV !== 'production') {
    montarSwagger(app);
  }

  // 0.0.0.0: escucha en todas las interfaces, para que el teléfono con Expo
  // llegue por la red local (con localhost solo respondería a esta PC).
  await app.listen(process.env.PORT ?? 3000, '0.0.0.0');
}
void bootstrap();
