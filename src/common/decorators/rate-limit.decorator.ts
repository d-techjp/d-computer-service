import { applyDecorators, SetMetadata, UseGuards } from '@nestjs/common';
import { ApiTooManyRequestsResponse } from '@nestjs/swagger';
import { RATE_LIMIT_KEY, RateLimitGuard, type RateLimitRule } from '../guards/rate-limit.guard';

/**
 * Giới hạn số lần một IP gọi route này. Đặt ở route `@Public()` mà mỗi lần gọi đều
 * tốn kém hoặc nguy hiểm: thử mật khẩu, tạo đơn (trừ kho, gửi mail cho shop).
 */
export const RateLimit = (rule: RateLimitRule) =>
    applyDecorators(
        SetMetadata(RATE_LIMIT_KEY, rule),
        UseGuards(RateLimitGuard),
        ApiTooManyRequestsResponse({
            description: `Quá ${rule.limit} lần trong ${rule.windowSeconds} giây từ cùng một IP`,
        }),
    );
