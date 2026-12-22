import { Injectable, type OnModuleInit } from '@nestjs/common';
import { collectDefaultMetrics, Counter, Histogram, Registry } from 'prom-client';

export type HttpLabels = { method: string; route: string; status_code: string };
export type RefundOutcome = 'ok' | 'error';
export type MailOutcome = 'sent' | 'failed' | 'skipped';

/** Bucket theo cảm nhận người dùng: < 100ms nhanh, > 2.5s là chậm rõ. */
const HTTP_BUCKETS = [0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];

/**
 * Nơi duy nhất khai báo metric của app. Registry riêng (không dùng registry global của
 * prom-client) để test tạo nhiều instance không đụng nhau.
 *
 * Nhãn chỉ nhận tập giá trị hữu hạn (route template, enum) — không bao giờ gắn id/URL thật,
 * nếu không số series trong Prometheus sẽ phình theo số đơn/khách.
 */
@Injectable()
export class MetricsService implements OnModuleInit {
    readonly registry = new Registry();

    private readonly httpDuration = new Histogram({
        name: 'http_request_duration_seconds',
        help: 'Thời gian xử lý request HTTP, theo route template',
        labelNames: ['method', 'route', 'status_code'] as const,
        buckets: HTTP_BUCKETS,
        registers: [this.registry],
    });

    private readonly ordersPlaced = new Counter({
        name: 'dcs_orders_placed_total',
        help: 'Đơn được nhận chính thức (COD vừa đặt, hoặc đơn online vừa nhận tiền)',
        labelNames: ['channel', 'source'] as const,
        registers: [this.registry],
    });

    private readonly orderStatusChanges = new Counter({
        name: 'dcs_order_status_changes_total',
        help: 'Số lần đơn đổi trạng thái',
        labelNames: ['from', 'to'] as const,
        registers: [this.registry],
    });

    private readonly stripeRefunds = new Counter({
        name: 'dcs_stripe_refunds_total',
        help: 'Hoàn tiền tự động qua Stripe (đơn huỷ/hết hàng khi tiền mới về)',
        labelNames: ['outcome'] as const,
        registers: [this.registry],
    });

    private readonly mailSent = new Counter({
        name: 'dcs_mail_sent_total',
        help: 'Email gửi qua Resend',
        labelNames: ['outcome'] as const,
        registers: [this.registry],
    });

    /** CPU/RAM/event loop/GC của Node — bật ở đây (không ở constructor) để unit test không chạy nền. */
    onModuleInit(): void {
        collectDefaultMetrics({ register: this.registry });
    }

    get contentType(): string {
        return this.registry.contentType;
    }

    render(): Promise<string> {
        return this.registry.metrics();
    }

    observeHttp(labels: HttpLabels, seconds: number): void {
        this.httpDuration.observe(labels, seconds);
    }

    orderPlaced(channel: string, source: string): void {
        this.ordersPlaced.inc({ channel, source });
    }

    orderStatusChanged(from: string, to: string): void {
        this.orderStatusChanges.inc({ from, to });
    }

    stripeRefund(outcome: RefundOutcome): void {
        this.stripeRefunds.inc({ outcome });
    }

    mail(outcome: MailOutcome): void {
        this.mailSent.inc({ outcome });
    }
}
