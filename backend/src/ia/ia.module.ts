import { Logger, Module } from '@nestjs/common';
import { AlmacenLimites } from '../comun/limite/almacen-limites';
import { type Entorno, ENTORNO, iaSimulada } from '../config/entorno';
import { PermisosModule } from '../permisos/permisos.module';
import { IaController } from './ia.controller';
import { IaService } from './ia.service';
import { PROVEEDOR_IA, type ProveedorIa } from './proveedor-ia';
import { ProveedorOpenAiCompatible, ProveedorSimulado } from './proveedores';

/** Elige el proveedor según el entorno (ya validado). */
export function crearProveedorIa(entorno: Entorno): ProveedorIa {
  if (iaSimulada(entorno)) {
    if (entorno.NODE_ENV !== 'test') {
      new Logger('IA').warn(
        'Sin IA_API_KEY o con IA_MOCK=true: el asistente responde con el proveedor simulado.',
      );
    }
    return new ProveedorSimulado();
  }
  return new ProveedorOpenAiCompatible({
    apiKey: entorno.IA_API_KEY!,
    baseUrl: entorno.IA_BASE_URL,
    modelo: entorno.IA_MODELO,
    tiempoMaximoMs: entorno.IA_TIEMPO_MAXIMO_MS,
  });
}

@Module({
  imports: [PermisosModule],
  controllers: [IaController],
  providers: [
    IaService,
    // Cuenta los límites por minuto en Redis (o en memoria si Redis falla).
    AlmacenLimites,
    { provide: PROVEEDOR_IA, inject: [ENTORNO], useFactory: crearProveedorIa },
  ],
  // Documentos analiza el archivo guardado con las mismas reglas que /ia.
  exports: [IaService],
})
export class IaModule {}
