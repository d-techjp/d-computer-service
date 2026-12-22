import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ApiKeysService } from '../application/api-keys.service';
import type { ApiKeyScope } from '../enums/api-key.enum';

export const API_KEY_SCOPE_KEY = 'apiKeyScope';
export const API_KEY_HEADER = 'X-API-Key';

/**
 * Request đã qua `ApiKeyGuard` — lấy id bằng `@CurrentApiKeyId()`.
 * `apiKeyPrefix` (phần công khai của key, admin cũng thấy) có từ lúc nhận ra key, kể cả khi sau
 * đó bị chặn 403/429: metrics và log dùng nó để biết request bị chặn là của máy nào.
 */
export type RequestWithApiKey = Request & { apiKeyId?: string; apiKeyPrefix?: string };

/** Chỉ gắn qua `@ApiKeyAuth(scope)`. */
@Injectable()
export class ApiKeyGuard implements CanActivate {
    constructor(
        private readonly reflector: Reflector,
        private readonly apiKeysService: ApiKeysService,
    ) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const scope = this.reflector.getAllAndOverride<ApiKeyScope | undefined>(API_KEY_SCOPE_KEY, [
            context.getHandler(),
            context.getClass(),
        ]);
        // Gắn guard mà quên khai scope là lỗi lập trình: chặn, không mở cửa.
        if (!scope) return false;

        const request = context.switchToHttp().getRequest<RequestWithApiKey>();
        const apiKey = await this.apiKeysService.authenticate(
            request.get(API_KEY_HEADER)?.trim(),
            scope,
            request.ip?.slice(0, 64) ?? null,
            (identified) => (request.apiKeyPrefix = identified.prefix),
        );
        request.apiKeyId = apiKey.id;
        return true;
    }
}
