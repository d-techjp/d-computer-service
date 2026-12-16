import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminApiKeysController } from './admin-api-keys.controller';
import { ApiKeyRateLimiter } from './application/api-key-rate-limiter';
import { ApiKeysService } from './application/api-keys.service';
import { ApiKeysRepository } from './domain/api-keys.repository';
import { ApiKey } from './entities/api-key.entity';
import { TypeOrmApiKeysRepository } from './infrastructure/typeorm-api-keys.repository';

@Module({
    imports: [TypeOrmModule.forFeature([ApiKey])],
    controllers: [AdminApiKeysController],
    providers: [
        ApiKeysService,
        ApiKeyRateLimiter,
        { provide: ApiKeysRepository, useClass: TypeOrmApiKeysRepository },
    ],
    exports: [ApiKeysService],
})
export class ApiKeysModule {}
