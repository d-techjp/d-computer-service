import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { REDIS_CLIENT } from '../../../redis/redis.constants';

export const API_KEY_MAX_REQUESTS_PER_MINUTE = 60;

const WINDOW_SECONDS = 60;

/** Đếm request theo từng key trong cửa sổ 1 phút — chặn máy khách bị lỗi gọi vòng lặp. */
@Injectable()
export class ApiKeyRateLimiter {
    private readonly logger = new Logger(ApiKeyRateLimiter.name);

    constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

    async isAllowed(apiKeyId: string): Promise<boolean> {
        const window = Math.floor(Date.now() / (WINDOW_SECONDS * 1000));
        const key = `rate:api-key:${apiKeyId}:${window}`;
        try {
            const results = await this.redis.multi().incr(key).expire(key, WINDOW_SECONDS).exec();
            return Number(results?.[0]?.[1] ?? 0) <= API_KEY_MAX_REQUESTS_PER_MINUTE;
        } catch (error) {
            // Redis sập thì cho qua: giới hạn này chống quá tải, không phải lớp xác thực.
            this.logger.warn(`Không đếm được request của API key: ${String(error)}`);
            return true;
        }
    }
}
