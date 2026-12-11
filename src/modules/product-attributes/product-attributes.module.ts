import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Product } from '../products/entities/product.entity';
import { AdminAttributesController } from './admin-attributes.controller';
import { AdminCategoryRefinementsController } from './admin-category-refinements.controller';
import { CategoryRefinementsService } from './application/category-refinements.service';
import { ProductAttributesService } from './application/product-attributes.service';
import { ProductAttributesRepository } from './domain/product-attributes.repository';
import { AttributeValue } from './entities/attribute-value.entity';
import { CategoryRefinement } from './entities/category-refinement.entity';
import { ProductAttributeAssignment } from './entities/product-attribute-assignment.entity';
import { ProductAttribute } from './entities/product-attribute.entity';
import { TypeOrmProductAttributesRepository } from './infrastructure/typeorm-product-attributes.repository';

/**
 * Thuộc tính lọc kiểu "refinement" của SFCC. Module chỉ có controller phía admin
 * (để phẳng ở gốc); storefront đọc bộ lọc qua `GET /products/facets` của module products.
 */
@Module({
    // Chỉ ĐỌC products -> forFeature thay vì import ProductsModule (tránh vòng import)
    imports: [
        TypeOrmModule.forFeature([
            ProductAttribute,
            AttributeValue,
            CategoryRefinement,
            ProductAttributeAssignment,
            Product,
        ]),
    ],
    controllers: [AdminAttributesController, AdminCategoryRefinementsController],
    providers: [
        ProductAttributesService,
        CategoryRefinementsService,
        { provide: ProductAttributesRepository, useClass: TypeOrmProductAttributesRepository },
    ],
    exports: [CategoryRefinementsService],
})
export class ProductAttributesModule {}
