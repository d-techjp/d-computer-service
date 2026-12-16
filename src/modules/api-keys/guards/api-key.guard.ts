import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ApiKeysService } from '../application/api-keys.service';
import type { ApiKeyScope } from '../enums/api-key.enum';

export const API_KEY_SCOPE_KEY = 'apiKeyScope';
export const API_KEY_HEADER = 'X-API-Key';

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

        const request = context.switchToHttp().getRequest<Request>();
        await this.apiKeysService.authenticate(
            request.get(API_KEY_HEADER)?.trim(),
            scope,
            request.ip?.slice(0, 64) ?? null,
        );
        return true;
    }
}
