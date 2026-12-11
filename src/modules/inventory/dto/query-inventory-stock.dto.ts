import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsInt, IsOptional, IsUUID, Min } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { toCsvArray, toInteger } from '../../../common/transformers/transform.helpers';

export class QueryInventoryStockDto extends PaginationQueryDto {
    @ApiPropertyOptional({
        format: 'uuid',
        description: 'Lọc theo danh mục, tính cả sản phẩm thuộc các danh mục con',
    })
    @IsUUID()
    @IsOptional()
    categoryId?: string;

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
