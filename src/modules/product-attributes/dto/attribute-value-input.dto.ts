import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator';
import { toTrimmed } from '../../../common/transformers/transform.helpers';

export class CreateAttributeValueDto {
    @ApiProperty({ example: 'LGA 1851' })
    @Transform(toTrimmed)
    @IsString()
    @MinLength(1)
    @MaxLength(100)
    value: string;

    @ApiPropertyOptional({ description: 'Bỏ trống = xếp cuối' })
    @IsInt()
    @Min(0)
    @IsOptional()
    position?: number;
}

/** Đổi tên giá trị thì mọi sản phẩm đang gắn nó đổi theo — đó là mục đích của giá trị chuẩn */
export class UpdateAttributeValueDto extends PartialType(CreateAttributeValueDto) {}
