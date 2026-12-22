import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import type { RequestWithApiKey } from '../api-keys/guards/api-key.guard';
import { MetricsService } from './application/metrics.service';
import { routeLabel } from './application/route-label';

/**
 * Đo mọi request ở tầng middleware (không phải interceptor): request bị guard chặn (401/403,
 * Turnstile, API key sai) hay lỗi chữ ký webhook Stripe vẫn được đếm — interceptor không thấy.
 */
@Injectable()
export class HttpMetricsMiddleware implements NestMiddleware {
    constructor(private readonly metrics: MetricsService) {}

    use(req: Request, res: Response, next: NextFunction): void {
        const startedAt = process.hrtime.bigint();
        res.once('finish', () => {
            const seconds = Number(process.hrtime.bigint() - startedAt) / 1e9;
            const route = routeLabel(req);
            const statusCode = String(res.statusCode);
            this.metrics.observeHttp(
                { method: req.method, route, status_code: statusCode },
                seconds,
            );

            // Lúc response xong guard đã chạy: có prefix là request của máy khách dùng API key
            const apiKey = (req as RequestWithApiKey).apiKeyPrefix;
            if (apiKey) this.metrics.apiKeyRequest(apiKey, route, statusCode);
        });
        next();
    }
}
