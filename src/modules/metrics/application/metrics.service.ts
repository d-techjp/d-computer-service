import { Injectable, type OnModuleInit } from '@nestjs/common';
import { collectDefaultMetrics, Counter, Histogram, Registry } from 'prom-client';
import { ORDER_STATUS_TRANSITIONS, OrderChannel, OrderSource } from '../../orders/enums/order.enum';

export type HttpLabels = { method: string; route: string; status_code: string };
type ApiKeyLabels = { key: string; route: string; status_code: string };
const REFUND_OUTCOMES = ['ok', 'error'] as const;
export type RefundOutcome = (typeof REFUND_OUTCOMES)[number];
const MAIL_OUTCOMES = ['sent', 'failed', 'skipped'] as const;
export type MailOutcome = (typeof MAIL_OUTCOMES)[number];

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

    /**
     * Request của máy khách dùng API key (/sync/*), theo key. Nhãn `key` là prefix công khai
     * (trang admin hiển thị đúng chuỗi này) — số key do admin tạo nên tập giá trị nhỏ.
     */
    private readonly apiKeyRequests = new Counter({
        name: 'dcs_api_key_requests_total',
        help: 'Request gọi bằng API key, theo key / route / mã trạng thái',
        labelNames: ['key', 'route', 'status_code'] as const,
        registers: [this.registry],
    });

    /** Series API key đã được Prometheus thấy ở 0 — từ đây cộng thẳng. */
    private readonly scrapedApiKeySeries = new Set<string>();
    /** Lần đếm của series mới, giữ lại tới sau lần scrape đầu tiên (xem `apiKeyRequest`). */
    private readonly pendingApiKeyCounts = new Map<string, { labels: ApiKeyLabels; n: number }>();

    constructor() {
        this.initZeroSeries();
    }

    /**
     * Tạo sẵn mọi series ở giá trị 0. Series sinh ra lúc đếm lần đầu đã mang giá trị 1, và
     * increase()/rate() của Prometheus coi mẫu đầu tiên là mốc nên bỏ qua đúng lần đếm đó
     * (đơn đầu tiên sau mỗi lần deploy sẽ không hiện trên dashboard, cảnh báo không kêu).
     */
    private initZeroSeries(): void {
        for (const channel of Object.values(OrderChannel)) {
            for (const source of Object.values(OrderSource)) {
                this.ordersPlaced.inc({ channel, source }, 0);
            }
        }
        for (const [from, targets] of Object.entries(ORDER_STATUS_TRANSITIONS)) {
            for (const to of targets) this.orderStatusChanges.inc({ from, to }, 0);
        }
        for (const outcome of REFUND_OUTCOMES) this.stripeRefunds.inc({ outcome }, 0);
        for (const outcome of MAIL_OUTCOMES) this.mailSent.inc({ outcome }, 0);
    }

    /** CPU/RAM/event loop/GC của Node — bật ở đây (không ở constructor) để unit test không chạy nền. */
    onModuleInit(): void {
        collectDefaultMetrics({ register: this.registry });
    }

    get contentType(): string {
        return this.registry.contentType;
    }

    async render(): Promise<string> {
        const body = await this.registry.metrics();
        this.flushPendingApiKeyCounts();
        return body;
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

    /**
     * Key là dữ liệu admin tạo (không liệt kê trước được như enum) nên không tạo sẵn ở 0 lúc
     * boot. Thay vào đó series mới được dựng ở 0 và giữ số đếm lại; lần scrape đầu tiên thấy 0,
     * sau đó mới cộng vào — nếu không, lần gọi đầu của mỗi key/route/mã sẽ bị increase() bỏ qua.
     */
    apiKeyRequest(key: string, route: string, statusCode: string): void {
        const labels: ApiKeyLabels = { key, route, status_code: statusCode };
        const id = `${key}|${route}|${statusCode}`;
        if (this.scrapedApiKeySeries.has(id)) {
            this.apiKeyRequests.inc(labels);
            return;
        }
        const pending = this.pendingApiKeyCounts.get(id);
        if (pending) {
            pending.n += 1;
            return;
        }
        this.apiKeyRequests.inc(labels, 0);
        this.pendingApiKeyCounts.set(id, { labels, n: 1 });
    }

    /** Gọi sau khi đã render: Prometheus vừa nhận mốc 0, giờ cộng phần đã giữ lại. */
    private flushPendingApiKeyCounts(): void {
        for (const [id, { labels, n }] of this.pendingApiKeyCounts) {
            this.apiKeyRequests.inc(labels, n);
            this.scrapedApiKeySeries.add(id);
        }
        this.pendingApiKeyCounts.clear();
    }
}
