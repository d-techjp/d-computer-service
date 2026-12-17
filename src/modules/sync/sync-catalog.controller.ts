import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiKeyAuth } from '../api-keys/decorators/api-key-auth.decorator';
import { ApiKeyScope } from '../api-keys/enums/api-key.enum';
import { LookupVariantDto } from '../products/dto/lookup-variant.dto';
import { SyncReferenceService } from './application/sync-reference.service';
import {
    SyncAttributeDto,
    SyncBrandDto,
    SyncCategoryDto,
    SyncLookupDto,
} from './dto/sync-reference.dto';

/** Phần tra cứu bot cần trước khi tạo sản phẩm / nhập kho. */
@ApiTags('Sync - Tra cứu')
@Controller('sync')
@ApiKeyAuth(ApiKeyScope.SYNC_READ)
export class SyncCatalogController {
    constructor(private readonly referenceService: SyncReferenceService) {}

    @Get('categories')
    @ApiOperation({ summary: 'Mọi danh mục đang hiển thị trên web' })
    @ApiOkResponse({ type: [SyncCategoryDto] })
    categories(): Promise<SyncCategoryDto[]> {
        return this.referenceService.listCategories();
    }

    @Get('categories/:id/attributes')
    @ApiOperation({
        summary: 'Bộ lọc của danh mục và các giá trị được chọn',
        description: 'Gồm cả bộ lọc thừa kế từ danh mục cha. Mảng rỗng = danh mục không có bộ lọc.',
    })
    @ApiOkResponse({ type: [SyncAttributeDto] })
    attributes(@Param('id', ParseUUIDPipe) id: string): Promise<SyncAttributeDto[]> {
        return this.referenceService.listAttributes(id);
    }

    @Get('brands')
    @ApiOperation({ summary: 'Mọi hãng đang hiển thị trên web' })
    @ApiOkResponse({ type: [SyncBrandDto] })
    brands(): Promise<SyncBrandDto[]> {
        return this.referenceService.listBrands();
    }

    @Get('products/lookup')
    @ApiOperation({
        summary: 'Tìm hàng theo SKU hoặc mã vạch, kèm tồn hiện tại',
        description: 'Gọi trước khi tạo sản phẩm. 404 = chưa có trên web. Thấy cả hàng nháp.',
    })
    @ApiOkResponse({ type: SyncLookupDto })
    lookup(@Query() { code }: LookupVariantDto): Promise<SyncLookupDto> {
        return this.referenceService.lookup(code);
    }
}
