import {
    Body,
    Delete,
    Get,
    HttpCode,
    HttpStatus,
    Param,
    ParseUUIDPipe,
    Patch,
    Post,
    Query,
} from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { LogActivity } from '../../common/decorators/activity-log.decorator';
import { AdminController } from '../../common/decorators/admin-controller.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PaginatedResult } from '../../common/dto/paginated-result.dto';
import { PermissionCode } from '../../common/enums/permission.enum';
import { ActivityAction } from '../activity-logs/enums/activity-action.enum';
import { Order } from '../orders/entities/order.entity';
import { PcBuildCatalogService } from './application/pc-build-catalog.service';
import { PcBuildComponentsService } from './application/pc-build-components.service';
import { PcBuildInvoiceService } from './application/pc-build-invoice.service';
import { PcBuildOrderService } from './application/pc-build-order.service';
import { PcBuildsService } from './application/pc-builds.service';
import { CreatePcBuildDto } from './dto/create-pc-build.dto';
import { CreatePcBuildOrderDto } from './dto/create-pc-build-order.dto';
import { PcBuildComponentSearchDto } from './dto/pc-build-component-search.dto';
import {
    PcBuildComponentDto,
    PcBuildCustomerDto,
    PcBuildDetailDto,
    PcBuildInvoiceDto,
    PcBuildListItemDto,
    PcBuildSlotDto,
} from './dto/pc-build-response.dto';
import {
    PcBuildComponentLookupDto,
    PcBuildCustomerQueryDto,
    QueryPcBuildDto,
} from './dto/query-pc-build.dto';
import { SearchPcBuildComponentsDto } from './dto/search-pc-build-components.dto';
import { UpdatePcBuildDto } from './dto/update-pc-build.dto';

/** Build PC tại quầy — chỉ có phía admin nên controller nằm ở gốc module. */
@AdminController('pc-builds', 'PC Builds')
@RequirePermissions(PermissionCode.PC_BUILDS_MANAGE)
export class PcBuildsController {
    constructor(
        private readonly pcBuildsService: PcBuildsService,
        private readonly componentsService: PcBuildComponentsService,
        private readonly invoiceService: PcBuildInvoiceService,
        private readonly catalogService: PcBuildCatalogService,
        private readonly orderService: PcBuildOrderService,
    ) {}

    @Get()
    @ApiOperation({ summary: 'Danh sách cấu hình Build PC (mới nhất trước)' })
    findAll(@Query() query: QueryPcBuildDto): Promise<PaginatedResult<PcBuildListItemDto>> {
        return this.pcBuildsService.findAll(query);
    }

    // Các đường dẫn cố định phải đứng TRƯỚC `:id`, không thì ParseUUIDPipe nuốt mất
    @Get('slots')
    @ApiOkResponse({ type: [PcBuildSlotDto] })
    @ApiOperation({
        summary: '9 nhóm linh kiện và danh mục tương ứng',
        description: 'FE dùng `categoryId` để lọc danh sách sản phẩm khi bấm "Chọn" một nhóm.',
    })
    slots(): Promise<PcBuildSlotDto[]> {
        return this.componentsService.listSlots();
    }

    @Get('components')
    @ApiOkResponse({ type: PcBuildComponentSearchDto })
    @ApiOperation({
        summary: 'Tìm linh kiện của một nhóm, có bộ lọc hãng/thuộc tính kèm số đếm',
        description:
            'Trong cùng nhóm lọc là HOẶC, giữa các nhóm là VÀ. Số đếm mỗi nhóm lọc bỏ qua ' +
            'lựa chọn của chính nhóm đó. Mỗi dòng là một biến thể; số đếm tính theo sản phẩm.',
    })
    searchComponents(
        @Query() query: SearchPcBuildComponentsDto,
    ): Promise<PcBuildComponentSearchDto> {
        return this.catalogService.search(query);
    }

    @Get('components/lookup')
    @ApiOkResponse({ type: PcBuildComponentDto })
    @ApiOperation({
        summary: 'Tra linh kiện theo mã quét (SKU / JAN), kèm nhóm linh kiện đã suy ra',
        description: '400 nếu sản phẩm không thuộc 9 nhóm hoặc không phải hàng thường.',
    })
    lookupComponent(@Query() query: PcBuildComponentLookupDto): Promise<PcBuildComponentDto> {
        return this.componentsService.lookup(query.code);
    }

    @Get('customers')
    @ApiOkResponse({ type: [PcBuildCustomerDto] })
    @ApiOperation({
        summary: 'Gợi ý khách hàng theo số điện thoại',
        description:
            'Giống `/admin/pos/customers` nhưng theo quyền Build PC (staff không có orders.manage).',
    })
    customers(@Query() query: PcBuildCustomerQueryDto): Promise<PcBuildCustomerDto[]> {
        return this.pcBuildsService.searchCustomers(query.phone);
    }

    @Get(':id')
    @ApiOkResponse({ type: PcBuildDetailDto })
    @ApiOperation({
        summary: 'Chi tiết cấu hình',
        description: 'Mỗi dòng kèm giá/tồn hiện tại, cờ `priceChanged` và `shortage`.',
    })
    findOne(@Param('id', ParseUUIDPipe) id: string): Promise<PcBuildDetailDto> {
        return this.pcBuildsService.findOne(id);
    }

    @Get(':id/invoice')
    @ApiOkResponse({ type: PcBuildInvoiceDto })
    @ApiOperation({
        summary: 'Dữ liệu in 請求書 A4: cấu hình + thông tin cửa hàng',
        description: 'Không cần quyền site.settings.manage — chỉ đọc phần in trên giấy.',
    })
    invoice(@Param('id', ParseUUIDPipe) id: string): Promise<PcBuildInvoiceDto> {
        return this.invoiceService.build(id);
    }

    @Post()
    @LogActivity({ action: ActivityAction.CREATE, resource: 'pc_build' })
    @ApiOkResponse({ type: PcBuildDetailDto })
    @ApiOperation({ summary: 'Tạo cấu hình', description: 'Đơn giá lấy giá hiện tại ở server.' })
    create(
        @Body() dto: CreatePcBuildDto,
        @CurrentUser('id') userId: string,
    ): Promise<PcBuildDetailDto> {
        return this.pcBuildsService.create(dto, userId);
    }

    @Patch(':id')
    @LogActivity({ action: ActivityAction.UPDATE, resource: 'pc_build' })
    @ApiOkResponse({ type: PcBuildDetailDto })
    @ApiOperation({
        summary: 'Sửa cấu hình',
        description: 'Gửi `items` thì thay nguyên danh sách và lấy lại giá hiện tại.',
    })
    update(
        @Param('id', ParseUUIDPipe) id: string,
        @Body() dto: UpdatePcBuildDto,
        @CurrentUser('id') userId: string,
    ): Promise<PcBuildDetailDto> {
        return this.pcBuildsService.update(id, dto, userId);
    }

    @Post(':id/duplicate')
    @LogActivity({ action: ActivityAction.CREATE, resource: 'pc_build' })
    @ApiOkResponse({ type: PcBuildDetailDto })
    @ApiOperation({ summary: 'Nhân bản cấu hình (số 請求書 mới, giá hiện tại)' })
    duplicate(
        @Param('id', ParseUUIDPipe) id: string,
        @CurrentUser('id') userId: string,
    ): Promise<PcBuildDetailDto> {
        return this.pcBuildsService.duplicate(id, userId);
    }

    @Post(':id/order')
    // Ghi đè quyền của class: lên đơn + thu tiền là việc của quyền đơn hàng, và
    // bước máy POS sau đó (`/admin/pos/*`) cũng đòi đúng quyền này
    @RequirePermissions(PermissionCode.ORDERS_MANAGE)
    @LogActivity({ action: ActivityAction.ORDER_PLACED, resource: 'order' })
    @ApiCreatedResponse({ type: Order })
    @ApiOperation({
        summary: 'Tạo đơn tại quầy từ cấu hình',
        description:
            'Linh kiện (giá hiện tại), khách và phí lắp ráp lấy từ cấu hình. Một cấu hình lên ' +
            'được nhiều đơn. `stripe_terminal` → gọi tiếp `POST /admin/pos/orders/:id/collect`.',
    })
    createOrder(
        @Param('id', ParseUUIDPipe) id: string,
        @Body() dto: CreatePcBuildOrderDto,
        @CurrentUser('id') userId: string,
    ): Promise<Order> {
        return this.orderService.createOrder(id, dto, userId);
    }

    @Delete(':id')
    @HttpCode(HttpStatus.NO_CONTENT)
    @LogActivity({ action: ActivityAction.DELETE, resource: 'pc_build' })
    @ApiOperation({ summary: 'Xoá mềm cấu hình' })
    remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
        return this.pcBuildsService.remove(id);
    }
}
