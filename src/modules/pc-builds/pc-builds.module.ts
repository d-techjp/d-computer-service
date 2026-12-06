import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Category } from '../categories/entities/category.entity';
import { ProductVariant } from '../products/entities/product-variant.entity';
import { ProductAttributesModule } from '../product-attributes/product-attributes.module';
import { SiteSettingsModule } from '../site-settings/site-settings.module';
import { UsersModule } from '../users/users.module';
import { PcBuildCatalogService } from './application/pc-build-catalog.service';
import { PcBuildComponentsService } from './application/pc-build-components.service';
import { PcBuildInvoiceService } from './application/pc-build-invoice.service';
import { PcBuildsService } from './application/pc-builds.service';
import { PcBuildCatalogRepository } from './domain/pc-build-catalog.repository';
import { PcBuildsRepository } from './domain/pc-builds.repository';
import { PcBuildItem } from './entities/pc-build-item.entity';
import { PcBuild } from './entities/pc-build.entity';
import { TypeOrmPcBuildCatalogRepository } from './infrastructure/typeorm-pc-build-catalog.repository';
import { TypeOrmPcBuildsRepository } from './infrastructure/typeorm-pc-builds.repository';
import { PcBuildsController } from './pc-builds.controller';

@Module({
    // Chỉ ĐỌC biến thể/danh mục -> forFeature thay vì import ProductsModule (tránh vòng import)
    imports: [
        TypeOrmModule.forFeature([PcBuild, PcBuildItem, ProductVariant, Category]),
        UsersModule,
        SiteSettingsModule,
        // Bộ lọc hiệu lực (gồm thừa kế) của danh mục — không tự tính lại ở đây
        ProductAttributesModule,
    ],
    controllers: [PcBuildsController],
    providers: [
        PcBuildsService,
        PcBuildComponentsService,
        PcBuildInvoiceService,
        PcBuildCatalogService,
        { provide: PcBuildsRepository, useClass: TypeOrmPcBuildsRepository },
        { provide: PcBuildCatalogRepository, useClass: TypeOrmPcBuildCatalogRepository },
    ],
    exports: [PcBuildsService],
})
export class PcBuildsModule {}
