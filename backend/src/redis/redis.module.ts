import { Global, Module } from '@nestjs/common';
import { RedisService } from './redis.service';

// Global: una sola conexión a Redis para toda la API, como PrismaModule.
@Global()
@Module({
  providers: [RedisService],
  exports: [RedisService],
})
export class RedisModule {}
