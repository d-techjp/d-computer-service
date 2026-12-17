import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { BrandsModule } from '../brands/brands.module';
import { CategoriesModule } from '../categories/categories.module';
import { Order } from '../orders/entities/order.entity';
import { ProductAttributesModule } from '../product-attributes/product-attributes.module';
import { ProductsModule } from '../products/products.module';
import { UploadsModule } from '../uploads/uploads.module';
import { SyncMovementService } from './application/sync-movement.service';
import { SyncProductCreateService } from './application/sync-product-create.service';
import { SyncReferenceService } from './application/sync-reference.service';
import { SyncWriteExecutor } from './application/sync-write-executor';
import { SyncService } from './application/sync.service';
import { SyncFeedRepository } from './domain/sync-feed.repository';
import { SyncWriteRepository } from './domain/sync-write.repository';
import { SyncWrite } from './entities/sync-write.entity';
import { TypeOrmSyncFeedRepository } from './infrastructure/typeorm-sync-feed.repository';
import { TypeOrmSyncWriteRepository } from './infrastructure/typeorm-sync-write.repository';
import { SyncCatalogController } from './sync-catalog.controller';
import { SyncWriteController } from './sync-write.controller';
import { SyncController } from './sync.controller';

/** Đơn hàng chỉ đọc nên đăng ký entity, không import OrdersModule. */
@Module({
    imports: [
        TypeOrmModule.forFeature([Order, SyncWrite]),
        ApiKeysModule,
        CategoriesModule,
        BrandsModule,
        ProductAttributesModule,
        ProductsModule,
        UploadsModule,
    ],
    controllers: [SyncController, SyncCatalogController, SyncWriteController],
    providers: [
        SyncService,
        SyncReferenceService,
        SyncProductCreateService,
        SyncMovementService,
        SyncWriteExecutor,
        { provide: SyncFeedRepository, useClass: TypeOrmSyncFeedRepository },
        { provide: SyncWriteRepository, useClass: TypeOrmSyncWriteRepository },
    ],
})
export class SyncModule {}
