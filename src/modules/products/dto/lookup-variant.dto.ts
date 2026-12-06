import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class LookupVariantDto {
    @ApiProperty({
        example: 'DELL-V3520-I5-16-512',
        description:
            'SKU (QR trên tem) hoặc mã vạch JAN/EAN — khớp chính xác, không phân biệt hoa thường',
    })
    @IsString()
    @IsNotEmpty()
    @MaxLength(100)
    code: string;
}
