import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { Order } from '../orders/entities/order.entity';
import { SyncService } from './application/sync.service';
import { SyncFeedRepository } from './domain/sync-feed.repository';
import { TypeOrmSyncFeedRepository } from './infrastructure/typeorm-sync-feed.repository';
import { SyncController } from './sync.controller';

/** Chỉ đọc dữ liệu của orders/products nên đăng ký entity, không import module của chúng. */
@Module({
    imports: [TypeOrmModule.forFeature([Order]), ApiKeysModule],
    controllers: [SyncController],
    providers: [SyncService, { provide: SyncFeedRepository, useClass: TypeOrmSyncFeedRepository }],
})
export class SyncModule {}
