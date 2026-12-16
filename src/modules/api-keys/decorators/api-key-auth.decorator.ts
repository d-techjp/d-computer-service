import { applyDecorators, SetMetadata, UseGuards } from '@nestjs/common';
import { ApiSecurity } from '@nestjs/swagger';
import { Public } from '../../../common/decorators/public.decorator';
import type { ApiKeyScope } from '../enums/api-key.enum';
import { API_KEY_SCOPE_KEY, ApiKeyGuard } from '../guards/api-key.guard';

/** Tên security scheme trong OpenAPI — khớp `addApiKey` ở `swagger.config.ts`. */
export const API_KEY_SECURITY = 'api-key';

/**
 * Route dành cho máy gọi bằng `X-API-Key`. `@Public()` ở đây chỉ để bỏ qua JWT —
 * route KHÔNG hề mở, `ApiKeyGuard` chặn thay. Nhờ tách hai lối, JWT của người dùng
 * không vào được route này và API key không vào được route nào khác.
 */
export const ApiKeyAuth = (scope: ApiKeyScope) =>
    applyDecorators(
        Public(),
        SetMetadata(API_KEY_SCOPE_KEY, scope),
        UseGuards(ApiKeyGuard),
        ApiSecurity(API_KEY_SECURITY),
    );
