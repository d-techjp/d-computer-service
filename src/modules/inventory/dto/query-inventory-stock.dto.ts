import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Min } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { toInteger } from '../../../common/transformers/transform.helpers';

export class QueryInventoryStockDto extends PaginationQueryDto {
    @ApiPropertyOptional({
        format: 'uuid',
        description: 'Lọc theo danh mục, tính cả sản phẩm thuộc các danh mục con',
    })
    @IsUUID()
    @IsOptional()
    categoryId?: string;

    @ApiPropertyOptional({ description: 'Tồn kho tối thiểu' })
    @Transform(toInteger)
    @IsInt()
    @Min(0)
    @IsOptional()
    minStock?: number;

    @ApiPropertyOptional({ description: 'Tồn kho tối đa' })
    @Transform(toInteger)
    @IsInt()
    @Min(0)
    @IsOptional()
    maxStock?: number;
}
