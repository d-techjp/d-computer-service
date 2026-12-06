import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
    ArrayMaxSize,
    IsArray,
    IsInt,
    IsOptional,
    IsString,
    IsUUID,
    Max,
    MaxLength,
    Min,
    MinLength,
    ValidateNested,
} from 'class-validator';
import { toTrimmed } from '../../../common/transformers/transform.helpers';

/** Một PC hiếm khi quá vài chục món; chặn trên để payload rác không làm nặng transaction */
export const MAX_PC_BUILD_ITEMS = 50;
const MAX_QUANTITY = 99;
const MAX_ASSEMBLY_FEE = 10_000_000;

export class PcBuildItemInputDto {
    @ApiProperty({
        format: 'uuid',
        description:
            'Biến thể linh kiện. Nhóm (CPU, RAM…) do server suy ra từ danh mục sản phẩm, ' +
            'đơn giá lấy giá hiện tại — client không gửi giá.',
    })
    @IsUUID()
    variantId: string;

    @ApiProperty({ example: 1, minimum: 1, maximum: MAX_QUANTITY })
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(MAX_QUANTITY)
    quantity: number;
}

export class CreatePcBuildDto {
    @ApiProperty({ example: 'Gaming i5 + RX6700XT' })
    @Transform(toTrimmed)
    @IsString()
    @MinLength(1)
    @MaxLength(150)
    name: string;

    @ApiPropertyOptional({ format: 'uuid', description: 'Khách có tài khoản (chọn từ gợi ý SĐT)' })
    @IsUUID()
    @IsOptional()
    customerId?: string;

    @ApiPropertyOptional({ example: 'SCOTT LA' })
    @Transform(toTrimmed)
    @IsString()
    @MaxLength(150)
    @IsOptional()
    customerName?: string;

    @ApiPropertyOptional({ example: '090-1234-5678' })
    @Transform(toTrimmed)
    @IsString()
    @MaxLength(30)
    @IsOptional()
    customerPhone?: string;

    @ApiPropertyOptional({ example: 'HYOGO-AKASHI' })
    @Transform(toTrimmed)
    @IsString()
    @MaxLength(500)
    @IsOptional()
    customerAddress?: string;

    @ApiProperty({ example: 5000, minimum: 0, description: 'Phí lắp ráp (JPY, 税込)' })
    @Type(() => Number)
    @IsInt()
    @Min(0)
    @Max(MAX_ASSEMBLY_FEE)
    assemblyFee: number;

    @ApiPropertyOptional()
    @Transform(toTrimmed)
    @IsString()
    @MaxLength(2000)
    @IsOptional()
    note?: string;

    @ApiProperty({
        type: [PcBuildItemInputDto],
        description: 'Thay NGUYÊN danh sách linh kiện. Không được trùng variantId.',
    })
    @IsArray()
    @ArrayMaxSize(MAX_PC_BUILD_ITEMS)
    @ValidateNested({ each: true })
    @Type(() => PcBuildItemInputDto)
    items: PcBuildItemInputDto[];
}
