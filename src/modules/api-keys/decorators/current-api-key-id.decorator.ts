import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { RequestWithApiKey } from '../guards/api-key.guard';

/** Id của API key đang gọi — chỉ dùng trong route gắn `@ApiKeyAuth(...)`. */
export const CurrentApiKeyId = createParamDecorator(
    (_data: unknown, ctx: ExecutionContext) =>
        ctx.switchToHttp().getRequest<RequestWithApiKey>().apiKeyId,
);
