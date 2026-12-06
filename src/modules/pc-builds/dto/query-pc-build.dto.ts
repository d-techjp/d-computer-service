import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { toTrimmed, toUpperTrimmed } from '../../../common/transformers/transform.helpers';

/** `search` khớp số 請求書, tên cấu hình, tên hoặc SĐT khách. */
export class QueryPcBuildDto extends PaginationQueryDto {}

export class PcBuildCustomerQueryDto {
    @ApiProperty({ example: '0901234', description: 'Một phần số điện thoại, tối thiểu 3 chữ số' })
    @Transform(toTrimmed)
    @IsString()
    @MaxLength(20)
    phone: string;
}

export class PcBuildComponentLookupDto {
    @ApiProperty({ example: 'CPU-INT-0001', description: 'SKU (QR trên tem) hoặc mã vạch JAN' })
    @Transform(toUpperTrimmed)
    @IsString()
    @MinLength(1)
    @MaxLength(100)
    code: string;
}
