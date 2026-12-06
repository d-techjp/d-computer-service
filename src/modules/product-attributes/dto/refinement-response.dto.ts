import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ProductAttribute } from '../entities/product-attribute.entity';

export class CategoryRefSummaryDto {
    @ApiProperty({ format: 'uuid' }) id: string;
    @ApiProperty() name: string;
}

export class EffectiveRefinementDto {
    @ApiProperty({ type: ProductAttribute, description: 'Kèm `values` đã sắp theo position' })
    attribute: ProductAttribute;

    @ApiPropertyOptional({
        type: CategoryRefSummaryDto,
        nullable: true,
        description: 'Danh mục cha mà bộ lọc này thừa kế từ đó; null = của chính danh mục',
    })
    inheritedFrom: CategoryRefSummaryDto | null;
}

export class ProductAttributesViewDto {
    @ApiPropertyOptional({ format: 'uuid', nullable: true })
    categoryId: string | null;

    @ApiProperty({
        type: [EffectiveRefinementDto],
        description: 'Thuộc tính cần khai cho sản phẩm = bộ lọc của danh mục (gồm thừa kế)',
    })
    refinements: EffectiveRefinementDto[];

    @ApiProperty({ type: [String], description: 'Value id sản phẩm đang mang' })
    valueIds: string[];
}
