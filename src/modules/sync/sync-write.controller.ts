import { Body, Controller, Headers, Post, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiCreatedResponse, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { LogActivity } from '../../common/decorators/activity-log.decorator';
import { ActivityAction } from '../activity-logs/enums/activity-action.enum';
import { ApiKeyAuth } from '../api-keys/decorators/api-key-auth.decorator';
import { CurrentApiKeyId } from '../api-keys/decorators/current-api-key-id.decorator';
import { ApiKeyScope } from '../api-keys/enums/api-key.enum';
import { MAX_IMAGES_PER_REQUEST } from '../uploads/constants/upload.constants';
import { buildImageMulterOptions } from '../uploads/multer-options';
import { SyncMovementService } from './application/sync-movement.service';
import { SyncProductCreateService } from './application/sync-product-create.service';
import { IDEMPOTENCY_HEADER } from './application/sync-write-executor';
import { CreatedSyncProductDto, CreateSyncProductDto } from './dto/create-sync-product.dto';
import { CreateSyncMovementDto, SyncMovementResultDto } from './dto/sync-movement.dto';

const RequiresIdempotencyKey = (): MethodDecorator =>
    ApiHeader({
        name: IDEMPOTENCY_HEADER,
        required: true,
        example: '6f1b8f0e-7c1d-4d5e-9a53-2d0f5c8f9b11',
        description:
            'Mã riêng của lệnh này (UUID). Gửi lại do mất mạng thì GIỮ NGUYÊN mã để không bị ghi hai lần',
    });

/** Chỉ thêm mới: cố ý không có endpoint sửa / xoá cho máy. Cần key có quyền ghi. */
@ApiTags('Sync - Ghi')
@Controller('sync')
@ApiKeyAuth(ApiKeyScope.SYNC_WRITE)
export class SyncWriteController {
    constructor(
        private readonly productCreateService: SyncProductCreateService,
        private readonly movementService: SyncMovementService,
    ) {}

    @RequiresIdempotencyKey()
    @Post('products')
    @LogActivity({ action: ActivityAction.CREATE, resource: 'product', description: 'Qua API' })
    @UseInterceptors(
        FilesInterceptor(
            'images',
            MAX_IMAGES_PER_REQUEST,
            buildImageMulterOptions(MAX_IMAGES_PER_REQUEST),
        ),
    )
    @ApiConsumes('multipart/form-data')
    @ApiOperation({
        summary: 'Tạo sản phẩm nháp chờ nhân viên duyệt, kèm số lượng nhập ban đầu',
        description: 'SKU hoặc mã vạch đã có trên web thì trả 409, không tạo trùng.',
    })
    @ApiCreatedResponse({ type: CreatedSyncProductDto })
    createProduct(
        @Body() dto: CreateSyncProductDto,
        @UploadedFiles() files: Express.Multer.File[] | undefined,
        @CurrentApiKeyId() apiKeyId: string,
        @Headers(IDEMPOTENCY_HEADER) idempotencyKey?: string,
    ): Promise<CreatedSyncProductDto> {
        return this.productCreateService.create(dto, files ?? [], { apiKeyId, idempotencyKey });
    }

    @RequiresIdempotencyKey()
    @Post('inventory/movements')
    @ApiOperation({
        summary: 'Nhập, xuất hoặc kiểm kê một SKU',
        description:
            'Gửi số thay đổi, không gửi số tồn cuối. KHÔNG gửi cho hàng bán / huỷ theo đơn trên ' +
            'web: web đã tự trừ và hoàn kho.',
    })
    @ApiCreatedResponse({ type: SyncMovementResultDto })
    createMovement(
        @Body() dto: CreateSyncMovementDto,
        @CurrentApiKeyId() apiKeyId: string,
        @Headers(IDEMPOTENCY_HEADER) idempotencyKey?: string,
    ): Promise<SyncMovementResultDto> {
        return this.movementService.create(dto, { apiKeyId, idempotencyKey });
    }
}
