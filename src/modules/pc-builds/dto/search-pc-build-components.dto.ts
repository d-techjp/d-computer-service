import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsEnum, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { toBoolean, toCsvArray } from '../../../common/transformers/transform.helpers';
import { PcBuildSlot } from '../enums/pc-build-slot.enum';

export const COMPONENT_SORT_COLUMNS = ['createdAt', 'price', 'name', 'soldCount'] as const;

/**
 * Tìm linh kiện cho một nhóm Build PC. `sortBy` nhận một trong
 * `COMPONENT_SORT_COLUMNS` (giá trị khác rơi về `createdAt`).
 */
export class SearchPcBuildComponentsDto extends PaginationQueryDto {
    @ApiProperty({ enum: PcBuildSlot })
    @IsEnum(PcBuildSlot)
    slot: PcBuildSlot;

    @ApiPropertyOptional({
        type: [String],
        description: 'Lọc hãng (HOẶC). `?brandIds=a,b` hoặc lặp tham số',
    })
    @Transform(toCsvArray)
    @IsArray()
    @ArrayMaxSize(50)
    @IsUUID('4', { each: true })
    @IsOptional()
    brandIds?: string[];

    @ApiPropertyOptional({
        type: [String],
        description:
            'Value id thuộc tính đã tích. Cùng thuộc tính là HOẶC, khác thuộc tính là VÀ. ' +
            'Value không thuộc bộ lọc của nhóm bị bỏ qua.',
    })
    @Transform(toCsvArray)
    @IsArray()
    @ArrayMaxSize(100)
    @IsUUID('4', { each: true })
    @IsOptional()
    valueIds?: string[];

    @ApiPropertyOptional({ description: 'true = chỉ biến thể còn hàng (hoặc không theo dõi kho)' })
    @Transform(toBoolean)
    @IsBoolean()
    @IsOptional()
    inStock?: boolean;
}
