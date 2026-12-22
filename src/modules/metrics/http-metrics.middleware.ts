import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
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
            this.metrics.observeHttp(
                {
                    method: req.method,
                    route: routeLabel(req),
                    status_code: String(res.statusCode),
                },
                seconds,
            );
        });
        next();
    }
}
