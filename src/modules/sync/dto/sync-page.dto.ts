import { ApiProperty } from '@nestjs/swagger';
import { PaginationMeta } from '../../../common/dto/paginated-result.dto';
import { SyncInventoryDto, SyncProductDto } from './sync-catalog.dto';
import { SyncOrderDto } from './sync-order.dto';

export class SyncPageDto<T> {
    items: T[];

    @ApiProperty({
        type: PaginationMeta,
        description:
            '`total` = số bản ghi khớp điều kiện đang gửi. Khi gửi `cursor` thì đó là số còn lại ' +
            'SAU cursor (gồm trang này) và `page` luôn là 1',
    })
    meta: PaginationMeta;

    @ApiProperty({
        type: String,
        nullable: true,
        example: 'MjAyNi0xMi0wMSAxMDowMDowMC4xMjM0NTYrMDB8...',
        description:
            'LƯU LẠI sau khi đã ghi xong `items`, gửi vào `cursor` ở lần gọi sau. Vẫn có giá trị ' +
            'khi đã đọc hết; chỉ null khi chưa từng có bản ghi nào',
    })
    nextCursor: string | null;

    @ApiProperty({ description: 'true = còn dữ liệu, gọi tiếp ngay; false = đợi chu kỳ sau' })
    hasMore: boolean;
}

/* Ba class con chỉ để Swagger mô tả đúng kiểu phần tử của `items`. */

export class SyncOrderPageDto extends SyncPageDto<SyncOrderDto> {
    @ApiProperty({ type: [SyncOrderDto] })
    declare items: SyncOrderDto[];
}

export class SyncProductPageDto extends SyncPageDto<SyncProductDto> {
    @ApiProperty({ type: [SyncProductDto] })
    declare items: SyncProductDto[];
}

export class SyncInventoryPageDto extends SyncPageDto<SyncInventoryDto> {
    @ApiProperty({ type: [SyncInventoryDto] })
    declare items: SyncInventoryDto[];
}
