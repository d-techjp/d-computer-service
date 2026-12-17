import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsISO8601, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { toTrimmed } from '../../../common/transformers/transform.helpers';

export class CreateApiKeyDto {
    @ApiProperty({ example: 'Máy shop Osaka', description: 'Tên để nhận ra key dùng ở đâu' })
    @Transform(toTrimmed)
    @IsString()
    @IsNotEmpty()
    @MaxLength(100)
    name: string;

    @ApiPropertyOptional({
        example: '2027-12-31T14:59:59.999Z',
        nullable: true,
        description: 'Bỏ trống = không hết hạn, dùng tới khi thu hồi',
    })
    @IsISO8601({ strict: true })
    @IsOptional()
    expiresAt?: string | null;

    @ApiPropertyOptional({
        default: false,
        description: 'true = key được tạo sản phẩm nháp và nhập / xuất kho, ngoài quyền đọc',
    })
    @IsBoolean()
    @IsOptional()
    canWrite?: boolean;
}
