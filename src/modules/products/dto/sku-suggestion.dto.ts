import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class SkuSuggestionQueryDto {
    @ApiProperty({ format: 'uuid', description: 'Danh mục của sản phẩm — bắt buộc' })
    @IsUUID()
    categoryId: string;

    @ApiPropertyOptional({ format: 'uuid', description: 'Bỏ trống → SKU dạng `{DANH MỤC}-{SỐ}`' })
    @IsUUID()
    @IsOptional()
    brandId?: string;
}

export class SkuAvailabilityQueryDto {
    @ApiProperty({ example: 'MOU-LOGI-0007' })
    @IsString()
    @IsNotEmpty()
    @MaxLength(100)
    sku: string;
}
