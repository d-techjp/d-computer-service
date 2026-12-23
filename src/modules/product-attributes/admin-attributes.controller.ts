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
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { LogActivity } from '../../common/decorators/activity-log.decorator';
import { AdminController } from '../../common/decorators/admin-controller.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionCode } from '../../common/enums/permission.enum';
import { ActivityAction } from '../activity-logs/enums/activity-action.enum';
import { ProductAttributesService } from './application/product-attributes.service';
import { CreateAttributeValueDto, UpdateAttributeValueDto } from './dto/attribute-value-input.dto';
import { CreateAttributeDto } from './dto/create-attribute.dto';
import { UpdateAttributeDto } from './dto/update-attribute.dto';
import { AttributeValue } from './entities/attribute-value.entity';
import { ProductAttribute } from './entities/product-attribute.entity';

/**
 * Thuộc tính lọc là một phần của phân loại hàng hoá -> dùng chung quyền quản lý
 * danh mục, không đẻ permission mới (đỡ migration cấp quyền + xoá cache Redis).
 */
@AdminController('attributes', 'Attributes')
@RequirePermissions(PermissionCode.PRODUCT_CATEGORY_MANAGE)
export class AdminAttributesController {
    constructor(private readonly attributesService: ProductAttributesService) {}

    @Get()
    @RequirePermissions(PermissionCode.PRODUCT_CATEGORY_MANAGE, PermissionCode.PRODUCT_MANAGE)
    @ApiOkResponse({ type: [ProductAttribute] })
    @ApiOperation({ summary: 'Mọi thuộc tính lọc kèm giá trị chuẩn (đã sắp thứ tự)' })
    findAll(): Promise<ProductAttribute[]> {
        return this.attributesService.findAll();
    }

    @Get(':id')
    @ApiOkResponse({ type: ProductAttribute })
    @ApiOperation({ summary: 'Chi tiết thuộc tính kèm giá trị' })
    findOne(@Param('id', ParseUUIDPipe) id: string): Promise<ProductAttribute> {
        return this.attributesService.findOne(id);
    }

    @Post()
    @LogActivity({ action: ActivityAction.CREATE, resource: 'attribute' })
    @ApiOkResponse({ type: ProductAttribute })
    @ApiOperation({ summary: 'Tạo thuộc tính, có thể kèm danh sách giá trị ban đầu' })
    create(@Body() dto: CreateAttributeDto): Promise<ProductAttribute> {
        return this.attributesService.create(dto);
    }

    @Patch(':id')
    @LogActivity({ action: ActivityAction.UPDATE, resource: 'attribute' })
    @ApiOkResponse({ type: ProductAttribute })
    @ApiOperation({ summary: 'Sửa thuộc tính (không gồm giá trị)' })
    update(
        @Param('id', ParseUUIDPipe) id: string,
        @Body() dto: UpdateAttributeDto,
    ): Promise<ProductAttribute> {
        return this.attributesService.update(id, dto);
    }

    @Delete(':id')
    @HttpCode(HttpStatus.NO_CONTENT)
    @LogActivity({ action: ActivityAction.DELETE, resource: 'attribute' })
    @ApiOperation({
        summary: 'Xoá thuộc tính',
        description: 'Xoá luôn giá trị, bộ lọc ở danh mục và gán trên sản phẩm.',
    })
    remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
        return this.attributesService.remove(id);
    }

    @Post(':id/values')
    @LogActivity({ action: ActivityAction.CREATE, resource: 'attribute_value' })
    @ApiOkResponse({ type: AttributeValue })
    @ApiOperation({ summary: 'Thêm giá trị chuẩn cho thuộc tính' })
    addValue(
        @Param('id', ParseUUIDPipe) id: string,
        @Body() dto: CreateAttributeValueDto,
    ): Promise<AttributeValue> {
        return this.attributesService.addValue(id, dto);
    }

    @Patch(':id/values/:valueId')
    @LogActivity({
        action: ActivityAction.UPDATE,
        resource: 'attribute_value',
        resourceIdParam: 'valueId',
    })
    @ApiOkResponse({ type: AttributeValue })
    @ApiOperation({
        summary: 'Sửa giá trị / thứ tự',
        description: 'Đổi tên thì mọi sản phẩm đang gắn giá trị này đổi theo.',
    })
    updateValue(
        @Param('id', ParseUUIDPipe) id: string,
        @Param('valueId', ParseUUIDPipe) valueId: string,
        @Body() dto: UpdateAttributeValueDto,
    ): Promise<AttributeValue> {
        return this.attributesService.updateValue(id, valueId, dto);
    }

    @Delete(':id/values/:valueId')
    @HttpCode(HttpStatus.NO_CONTENT)
    @LogActivity({
        action: ActivityAction.DELETE,
        resource: 'attribute_value',
        resourceIdParam: 'valueId',
    })
    @ApiOperation({
        summary: 'Xoá giá trị',
        description: 'Sản phẩm đang gắn giá trị này mất luôn gán đó.',
    })
    removeValue(
        @Param('id', ParseUUIDPipe) id: string,
        @Param('valueId', ParseUUIDPipe) valueId: string,
    ): Promise<void> {
        return this.attributesService.removeValue(id, valueId);
    }
}
