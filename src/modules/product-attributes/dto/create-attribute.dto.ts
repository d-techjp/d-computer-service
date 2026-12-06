import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
    ArrayMaxSize,
    ArrayUnique,
    IsArray,
    IsBoolean,
    IsInt,
    IsOptional,
    IsString,
    Matches,
    MaxLength,
    Min,
    MinLength,
} from 'class-validator';
import { toTrimmed } from '../../../common/transformers/transform.helpers';

export class CreateAttributeDto {
    @ApiProperty({ example: 'socket', description: 'a–z, 0–9, _ ; 2–50 ký tự, duy nhất' })
    @Transform(toTrimmed)
    @Matches(/^[a-z0-9_]{2,50}$/, { message: 'Mã chỉ gồm a–z, 0–9, dấu _ (2–50 ký tự)' })
    code: string;

    @ApiProperty({ example: 'Socket' })
    @Transform(toTrimmed)
    @IsString()
    @MinLength(1)
    @MaxLength(100)
    name: string;

    @ApiPropertyOptional({ default: false })
    @IsBoolean()
    @IsOptional()
    allowMultiple?: boolean;

    @ApiPropertyOptional({ default: 0 })
    @IsInt()
    @Min(0)
    @IsOptional()
    position?: number;

    @ApiPropertyOptional({
        type: [String],
        example: ['LGA 1700', 'LGA 1851', 'AM5'],
        description: 'Giá trị ban đầu, thứ tự mảng = thứ tự hiển thị',
    })
    @IsArray()
    @ArrayMaxSize(200)
    @ArrayUnique({ message: 'Giá trị bị trùng' })
    @IsString({ each: true })
    @MinLength(1, { each: true })
    @MaxLength(100, { each: true })
    @IsOptional()
    values?: string[];
}
