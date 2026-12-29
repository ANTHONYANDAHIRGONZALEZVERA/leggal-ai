import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configurarSeguridadHttp } from './comun/seguridad/seguridad-http';
import { type Entorno, ENTORNO } from './config/entorno';
import { montarSwagger } from './swagger';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const entorno = app.get<Entorno>(ENTORNO);

  // Helmet, CORS cerrado y proxy de confianza (B12). El límite global de
  // peticiones va como guard en AppModule.
  configurarSeguridadHttp(app, entorno);

  // montarSwagger ya se niega en producción; este if es una segunda barrera.
  if (entorno.NODE_ENV !== 'production') {
    montarSwagger(app);
  }

  // 0.0.0.0: escucha en todas las interfaces, para que el teléfono con Expo
  // llegue por la red local (con localhost solo respondería a esta PC).
  await app.listen(entorno.PORT, '0.0.0.0');
}
void bootstrap();
