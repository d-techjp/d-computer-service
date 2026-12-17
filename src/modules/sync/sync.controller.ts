import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiKeyAuth } from '../api-keys/decorators/api-key-auth.decorator';
import { ApiKeyScope } from '../api-keys/enums/api-key.enum';
import { SyncService } from './application/sync.service';
import { SyncInventoryPageDto, SyncOrderPageDto, SyncProductPageDto } from './dto/sync-page.dto';
import { SyncQueryDto } from './dto/sync-query.dto';

/** Cho phần mềm sổ bán hàng ở shop kéo dữ liệu về. Feed chỉ đọc, xác thực bằng `X-API-Key`. */
@ApiTags('Sync')
@Controller('sync')
@ApiKeyAuth(ApiKeyScope.SYNC_READ)
export class SyncController {
    constructor(private readonly syncService: SyncService) {}

    @Get('orders')
    @ApiOperation({
        summary: 'Đơn hàng, sắp theo lần cập nhật cũ → mới',
        description:
            'Trả mọi trạng thái, gồm đơn huỷ / hoàn tiền. Đơn đổi trạng thái sẽ xuất hiện lại ' +
            'với cùng `id` — ghi đè theo `id`.',
    })
    @ApiOkResponse({ type: SyncOrderPageDto })
    orders(@Query() query: SyncQueryDto): Promise<SyncOrderPageDto> {
        return this.syncService.listOrders(query);
    }

    @Get('products')
    @ApiOperation({
        summary: 'Sản phẩm, mỗi dòng một biến thể (SKU)',
        description: 'Gồm cả hàng ngừng bán / đã xoá. Ghi đè theo `variantId`.',
    })
    @ApiOkResponse({ type: SyncProductPageDto })
    products(@Query() query: SyncQueryDto): Promise<SyncProductPageDto> {
        return this.syncService.listProducts(query);
    }

    @Get('inventory')
    @ApiOperation({
        summary: 'Tồn kho hiện tại theo biến thể (SKU)',
        description: 'Là số tồn tại thời điểm gọi, không phải lịch sử. Ghi đè theo `variantId`.',
    })
    @ApiOkResponse({ type: SyncInventoryPageDto })
    inventory(@Query() query: SyncQueryDto): Promise<SyncInventoryPageDto> {
        return this.syncService.listInventory(query);
    }
}
