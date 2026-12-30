import { Logger, Module } from '@nestjs/common';
import { AlmacenLimites } from '../comun/limite/almacen-limites';
import { type Entorno, ENTORNO, iaSimulada } from '../config/entorno';
import { PermisosModule } from '../permisos/permisos.module';
import { IaController } from './ia.controller';
import { IaService } from './ia.service';
import { ProveedorGemini } from './proveedor-gemini';
import { PROVEEDOR_IA, type ProveedorIa } from './proveedor-ia';
import {
  nombreProveedor,
  ProveedorOpenAiCompatible,
  ProveedorSimulado,
} from './proveedores';
import {
  PROVEEDOR_VOZ,
  type ProveedorVoz,
  ProveedorVozGemini,
  ProveedorVozSimulado,
} from './proveedor-voz';
import { RagService } from './rag.service';

/**
 * Elige el proveedor según el entorno (ya validado). Gemini va por su API
 * nativa (es la que busca en Google); el resto, por la compatible con OpenAI.
 */
export function crearProveedorIa(entorno: Entorno): ProveedorIa {
  if (iaSimulada(entorno)) {
    if (entorno.NODE_ENV !== 'test') {
      new Logger('IA').warn(
        'Sin IA_API_KEY o con IA_MOCK=true: el asistente responde con el proveedor simulado.',
      );
    }
    return new ProveedorSimulado();
  }
  const opciones = {
    apiKey: entorno.IA_API_KEY!,
    baseUrl: entorno.IA_BASE_URL,
    modelo: entorno.IA_MODELO,
    tiempoMaximoMs: entorno.IA_TIEMPO_MAXIMO_MS,
  };
  if (nombreProveedor(entorno.IA_BASE_URL) === 'gemini') {
    return new ProveedorGemini(opciones);
  }
  return new ProveedorOpenAiCompatible(opciones);
}

/**
 * Proveedor de voz (POST /ia/tts): solo Gemini, con la misma clave del chat.
 * Con IA_MOCK=true, el simulado. Sin IA_API_KEY o con otro proveedor de chat
 * devuelve null: la API arranca igual y la ruta responde 503
 * IA_VOZ_NO_DISPONIBLE.
 */
export function crearProveedorVoz(entorno: Entorno): ProveedorVoz | null {
  if (entorno.IA_MOCK) return new ProveedorVozSimulado();
  if (!entorno.IA_API_KEY) return null;
  if (nombreProveedor(entorno.IA_BASE_URL) !== 'gemini') return null;
  return new ProveedorVozGemini({
    apiKey: entorno.IA_API_KEY,
    baseUrl: entorno.IA_BASE_URL,
    modelo: entorno.IA_MODELO_VOZ,
    tiempoMaximoMs: entorno.IA_TIEMPO_MAXIMO_MS,
  });
}

@Module({
  imports: [PermisosModule],
  controllers: [IaController],
  providers: [
    IaService,
    RagService,
    // Cuenta los límites por minuto en Redis (o en memoria si Redis falla).
    AlmacenLimites,
    { provide: PROVEEDOR_IA, inject: [ENTORNO], useFactory: crearProveedorIa },
    { provide: PROVEEDOR_VOZ, inject: [ENTORNO], useFactory: crearProveedorVoz },
  ],
  // Las tareas programadas revisan el índice del RAG.
  exports: [RagService],
})
export class IaModule {}
