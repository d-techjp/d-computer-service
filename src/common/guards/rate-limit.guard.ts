import {
    type CanActivate,
    type ExecutionContext,
    HttpException,
    HttpStatus,
    Inject,
    Injectable,
    Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type Redis from 'ioredis';
import { REDIS_CLIENT } from '../../redis/redis.constants';

export const RATE_LIMIT_KEY = 'rateLimit';

export interface RateLimitRule {
    /** Tên nhóm đếm, nằm trong key Redis. Mỗi route (hoặc nhóm route đếm chung) một tên */
    name: string;
    /** Số request tối đa của một IP trong một cửa sổ */
    limit: number;
    windowSeconds: number;
}

/**
 * IP thật của khách. Sau Cloudflare thì `request.ip` là IP của Cloudflare — đếm theo nó
 * là gom mọi khách vào chung một ô và chặn nhầm người vô can; Cloudflare gửi IP thật ở
 * `CF-Connecting-IP`. Không qua Cloudflare thì dùng `request.ip` (đã tính `trust proxy`).
 */
export function resolveClientIp(request: Request): string {
    const header = request.headers['cf-connecting-ip'];
    const fromCloudflare = Array.isArray(header) ? header[0] : header;
    return (fromCloudflare?.trim() || request.ip || 'unknown').slice(0, 64);
}

/**
 * Giới hạn số request theo IP cho route gắn `@RateLimit(...)`: chặn dò mật khẩu và
 * script đặt đơn hàng loạt. Đếm theo cửa sổ cố định trong Redis, cùng cách với
 * `ApiKeyRateLimiter`.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
    private readonly logger = new Logger(RateLimitGuard.name);

    constructor(
        private readonly reflector: Reflector,
        @Inject(REDIS_CLIENT) private readonly redis: Redis,
    ) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const rule = this.reflector.get<RateLimitRule | undefined>(
            RATE_LIMIT_KEY,
            context.getHandler(),
        );
        if (!rule) return true;

        const ip = resolveClientIp(context.switchToHttp().getRequest<Request>());
        const window = Math.floor(Date.now() / (rule.windowSeconds * 1000));
        const key = `rate:${rule.name}:${ip}:${window}`;

        let count: number;
        try {
            const results = await this.redis
                .multi()
                .incr(key)
                .expire(key, rule.windowSeconds)
                .exec();
            count = Number(results?.[0]?.[1] ?? 0);
        } catch (error) {
            // Redis sập thì cho qua: thà mất lớp chặn một lúc còn hơn khoá cả đăng nhập lẫn đặt hàng
            this.logger.warn(`Không đếm được request cho "${rule.name}": ${String(error)}`);
            return true;
        }
        if (count <= rule.limit) return true;

        // Chỉ ghi log lần đầu vượt ngưỡng của mỗi cửa sổ, kẻo chính kẻ tấn công làm đầy log
        if (count === rule.limit + 1) {
            this.logger.warn(
                `Chặn ${ip} ở "${rule.name}": quá ${rule.limit} lần / ${rule.windowSeconds}s`,
            );
        }
        throw new HttpException(
            'Bạn thao tác quá nhiều lần. Vui lòng thử lại sau ít phút.',
            HttpStatus.TOO_MANY_REQUESTS,
        );
    }
}
