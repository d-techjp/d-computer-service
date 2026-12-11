import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
    ArrayMaxSize,
    IsArray,
    IsBoolean,
    IsEnum,
    IsNumber,
    IsOptional,
    IsUUID,
    Min,
} from 'class-validator';
import { toBoolean, toCsvArray } from '../../../common/transformers/transform.helpers';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { ProductCondition, ProductStatus, ProductType } from '../entities/product.entity';

export class QueryProductDto extends PaginationQueryDto {
    @ApiPropertyOptional({ enum: ProductType })
    @IsEnum(ProductType)
    @IsOptional()
    productType?: ProductType;

    @ApiPropertyOptional({ format: 'uuid' })
    @IsUUID()
    @IsOptional()
    categoryId?: string;

    @ApiPropertyOptional({
        default: false,
        description: 'true = lấy cả sản phẩm thuộc danh mục con của categoryId',
    })
    @Transform(toBoolean)
    @IsBoolean()
    @IsOptional()
    includeSubCategories?: boolean;

    @ApiPropertyOptional({
        type: String,
        description:
            'Lọc theo nhiều danh mục, khớp ĐÚNG các id đã gửi (không tự tính danh mục con) — ' +
            'phân tách bằng dấu phẩy hoặc lặp tham số. Có giá trị thì `categoryId` bị bỏ qua.',
    })
    @Transform(toCsvArray)
    @IsArray()
    @IsUUID(undefined, { each: true })
    @ArrayMaxSize(200)
    @IsOptional()
    categoryIds?: string[];

    @ApiPropertyOptional({ format: 'uuid' })
    @IsUUID()
    @IsOptional()
    brandId?: string;

    @ApiPropertyOptional({ enum: ProductStatus })
    @IsEnum(ProductStatus)
    @IsOptional()
    status?: ProductStatus;

    @ApiPropertyOptional({ enum: ProductCondition, description: 'Lọc hàng mới / hàng cũ' })
    @IsEnum(ProductCondition)
    @IsOptional()
    condition?: ProductCondition;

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
