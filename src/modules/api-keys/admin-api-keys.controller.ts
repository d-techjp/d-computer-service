import { Body, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { LogActivity } from '../../common/decorators/activity-log.decorator';
import { AdminController } from '../../common/decorators/admin-controller.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionCode } from '../../common/enums/permission.enum';
import { ActivityAction } from '../activity-logs/enums/activity-action.enum';
import { ApiKeysService } from './application/api-keys.service';
import { ApiKeyViewDto, CreatedApiKeyDto } from './dto/api-key-view.dto';
import { CreateApiKeyDto } from './dto/create-api-key.dto';

@AdminController('api-keys', 'API Keys')
@RequirePermissions(PermissionCode.API_KEYS_MANAGE)
export class AdminApiKeysController {
    constructor(private readonly apiKeysService: ApiKeysService) {}

    @Get()
    @ApiOperation({ summary: 'Danh sách API key, gồm cả key đã thu hồi / hết hạn' })
    @ApiOkResponse({ type: [ApiKeyViewDto] })
    findAll(): Promise<ApiKeyViewDto[]> {
        return this.apiKeysService.findAll();
    }

    @Post()
    @LogActivity({ action: ActivityAction.CREATE, resource: 'api_key' })
    @ApiOperation({
        summary: 'Tạo API key cho máy shop (mặc định chỉ đọc)',
        description: 'Trường `key` chỉ trả về đúng một lần ở response này.',
    })
    @ApiCreatedResponse({ type: CreatedApiKeyDto })
    create(
        @Body() dto: CreateApiKeyDto,
        @CurrentUser('id') userId: string,
    ): Promise<CreatedApiKeyDto> {
        return this.apiKeysService.create(dto, userId);
    }

    @Post(':id/revoke')
    @HttpCode(HttpStatus.OK)
    @LogActivity({ action: ActivityAction.UPDATE, resource: 'api_key', description: 'Thu hồi' })
    @ApiOperation({ summary: 'Thu hồi API key — có hiệu lực ngay, không khôi phục được' })
    @ApiOkResponse({ type: ApiKeyViewDto })
    revoke(@Param('id', ParseUUIDPipe) id: string): Promise<ApiKeyViewDto> {
        return this.apiKeysService.revoke(id);
    }
}
