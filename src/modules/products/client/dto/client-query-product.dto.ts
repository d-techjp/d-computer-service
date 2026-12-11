import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
    ArrayMaxSize,
    IsArray,
    IsBoolean,
    IsEnum,
    IsIn,
    IsNumber,
    IsOptional,
    IsString,
    IsUUID,
    Matches,
    Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';
import { toBoolean, toCsvArray } from '../../../../common/transformers/transform.helpers';
import { PRICE_RANGE_PATTERN } from '../../../product-attributes/application/price-ranges';
import { ProductStatus, ProductType } from '../../entities/product.entity';
import { VISIBLE_STATUSES } from '../client-visibility';

/**
 * Bộ lọc storefront được phép dùng. `status` chỉ nhận trạng thái công khai; service
 * vẫn áp thêm `VISIBLE_STATUSES` nên client không thể nới rộng sang draft/archive.
 *
 * `category`/`brand` nhận slug (không phải id) để URL trên storefront thân thiện SEO;
 * `ClientProductsService` tự resolve sang uuid trước khi giao cho `ProductsService`.
 */
export class ClientQueryProductDto extends PaginationQueryDto {
    @ApiPropertyOptional({ enum: ProductType })
    @IsEnum(ProductType)
    @IsOptional()
    productType?: ProductType;

    @ApiPropertyOptional({ example: 'laptop', description: 'Slug danh mục' })
    @IsString()
    @IsOptional()
    category?: string;

    @ApiPropertyOptional({
        default: false,
        description: 'true = lấy cả sản phẩm thuộc danh mục con của category',
    })
    @Transform(toBoolean)
    @IsBoolean()
    @IsOptional()
    includeSubCategories?: boolean;

    @ApiPropertyOptional({
        type: String,
        example: 'dell,asus',
        description: 'Slug thương hiệu — nhiều hãng phân tách bằng dấu phẩy (HOẶC)',
    })
    @Transform(toCsvArray)
    @IsArray()
    @IsString({ each: true })
    @ArrayMaxSize(50)
    @IsOptional()
    brand?: string[];

    @ApiPropertyOptional({
        type: String,
        description:
            'Id giá trị thuộc tính (bộ lọc của danh mục), phân tách bằng dấu phẩy. Cùng ' +
            'thuộc tính là HOẶC, khác thuộc tính là VÀ. Id không thuộc bộ lọc của `category` bị bỏ qua.',
    })
    @Transform(toCsvArray)
    @IsArray()
    @IsUUID(undefined, { each: true })
    @ArrayMaxSize(100)
    @IsOptional()
    values?: string[];

    @ApiPropertyOptional({
        type: String,
        example: '50000-100000,300000-',
        description:
            'Khoảng giá `min-max` (gồm min, không gồm max; bỏ trống max = không giới hạn), ' +
            'nhiều khoảng phân tách bằng dấu phẩy (HOẶC). So với giá thấp nhất của sản phẩm.',
    })
    @Transform(toCsvArray)
    @IsArray()
    @Matches(PRICE_RANGE_PATTERN, { each: true })
    @ArrayMaxSize(20)
    @IsOptional()
    priceRanges?: string[];

    @ApiPropertyOptional({ enum: VISIBLE_STATUSES })
    @IsIn(VISIBLE_STATUSES)
    @IsOptional()
    status?: ProductStatus;

    @ApiPropertyOptional({ example: 5000000 })
    @Type(() => Number)
    @IsNumber()
    @Min(0)
    @IsOptional()
    minPrice?: number;

    @ApiPropertyOptional({ example: 30000000 })
    @Type(() => Number)
    @IsNumber()
    @Min(0)
    @IsOptional()
    maxPrice?: number;

    @ApiPropertyOptional({ description: 'true = chỉ lấy sản phẩm còn hàng' })
    @Transform(toBoolean)
    @IsBoolean()
    @IsOptional()
    inStock?: boolean;

    @ApiPropertyOptional()
    @Transform(toBoolean)
    @IsBoolean()
    @IsOptional()
    isFeatured?: boolean;
}
