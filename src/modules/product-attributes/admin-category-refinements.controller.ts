import { Body, Get, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { LogActivity } from '../../common/decorators/activity-log.decorator';
import { AdminController } from '../../common/decorators/admin-controller.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionCode } from '../../common/enums/permission.enum';
import { ActivityAction } from '../activity-logs/enums/activity-action.enum';
import { CategoryRefinementsService } from './application/category-refinements.service';
import { EffectiveRefinementDto, ProductAttributesViewDto } from './dto/refinement-response.dto';
import { SetCategoryRefinementsDto, SetProductAttributesDto } from './dto/set-refinements.dto';

/**
 * Bộ lọc của danh mục và thuộc tính của sản phẩm. Đặt ở module này (không ở
 * categories/products) vì module này sở hữu các bảng; đường dẫn vẫn nằm dưới
 * `/admin/categories/*` và `/admin/products/*` cho dễ hiểu ở phía FE.
 */
@AdminController('', 'Attributes')
export class AdminCategoryRefinementsController {
    constructor(private readonly refinementsService: CategoryRefinementsService) {}

    @Get('categories/:id/refinements')
    // Form sản phẩm cũng cần (chọn danh mục -> hiện thuộc tính phải khai)
    @RequirePermissions(PermissionCode.PRODUCT_CATEGORY_MANAGE, PermissionCode.PRODUCT_MANAGE)
    @ApiOkResponse({ type: [EffectiveRefinementDto] })
    @ApiOperation({
        summary: 'Bộ lọc hiệu lực của danh mục (gồm phần thừa kế từ danh mục cha)',
        description: 'Dòng có `inheritedFrom` là của danh mục cha, sửa ở danh mục cha.',
    })
    findForCategory(@Param('id', ParseUUIDPipe) id: string): Promise<EffectiveRefinementDto[]> {
        return this.refinementsService.effectiveFor(id);
    }

    @Put('categories/:id/refinements')
    @RequirePermissions(PermissionCode.PRODUCT_CATEGORY_MANAGE)
    @LogActivity({ action: ActivityAction.UPDATE, resource: 'category_refinements' })
    @ApiOkResponse({ type: [EffectiveRefinementDto] })
    @ApiOperation({ summary: 'Đặt bộ lọc riêng của danh mục (thay nguyên danh sách)' })
    setForCategory(
        @Param('id', ParseUUIDPipe) id: string,
        @Body() dto: SetCategoryRefinementsDto,
    ): Promise<EffectiveRefinementDto[]> {
        return this.refinementsService.setOwn(id, dto.attributeIds);
    }

    @Get('products/:id/attributes')
    @RequirePermissions(PermissionCode.PRODUCT_MANAGE)
    @ApiOkResponse({ type: ProductAttributesViewDto })
    @ApiOperation({ summary: 'Thuộc tính cần khai của sản phẩm và giá trị đang gắn' })
    findForProduct(@Param('id', ParseUUIDPipe) id: string): Promise<ProductAttributesViewDto> {
        return this.refinementsService.productView(id);
    }

    @Put('products/:id/attributes')
    @RequirePermissions(PermissionCode.PRODUCT_MANAGE)
    @LogActivity({ action: ActivityAction.UPDATE, resource: 'product_attributes' })
    @ApiOkResponse({ type: ProductAttributesViewDto })
    @ApiOperation({ summary: 'Gắn giá trị thuộc tính cho sản phẩm (thay nguyên danh sách)' })
    setForProduct(
        @Param('id', ParseUUIDPipe) id: string,
        @Body() dto: SetProductAttributesDto,
    ): Promise<ProductAttributesViewDto> {
        return this.refinementsService.setProductValues(id, dto.valueIds);
    }
}
