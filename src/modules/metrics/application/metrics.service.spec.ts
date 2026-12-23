import { MetricsService } from './metrics.service';

describe('MetricsService', () => {
    let metrics: MetricsService;

    beforeEach(() => {
        metrics = new MetricsService();
    });

    it('ghi histogram HTTP theo method/route/status', async () => {
        metrics.observeHttp(
            { method: 'GET', route: '/api/v1/orders/:id', status_code: '200' },
            0.07,
        );

        const output = await metrics.render();
        expect(output).toContain(
            'http_request_duration_seconds_count{method="GET",route="/api/v1/orders/:id",status_code="200"} 1',
        );
        expect(output).toContain(
            'http_request_duration_seconds_bucket{le="0.1",method="GET",route="/api/v1/orders/:id",status_code="200"} 1',
        );
    });

    it('đếm đơn, đổi trạng thái, hoàn tiền và email theo nhãn', async () => {
        metrics.orderPlaced('online', 'website');
        metrics.orderPlaced('online', 'website');
        metrics.orderStatusChanged('awaiting_payment', 'cancelled');
        metrics.stripeRefund('ok');
        metrics.mail('failed');

        const output = await metrics.render();
        expect(output).toContain('dcs_orders_placed_total{channel="online",source="website"} 2');
        expect(output).toContain(
            'dcs_order_status_changes_total{from="awaiting_payment",to="cancelled"} 1',
        );
        expect(output).toContain('dcs_stripe_refunds_total{outcome="ok"} 1');
        expect(output).toContain('dcs_mail_sent_total{outcome="failed"} 1');
    });

    it('tạo sẵn series ở 0 để Prometheus không bỏ qua lần đếm đầu tiên', async () => {
        const output = await metrics.render();
        expect(output).toContain('dcs_orders_placed_total{channel="online",source="website"} 0');
        expect(output).toContain('dcs_orders_placed_total{channel="in_store",source="facebook"} 0');
        expect(output).toContain('dcs_order_status_changes_total{from="pending",to="confirmed"} 0');
        expect(output).toContain(
            'dcs_order_status_changes_total{from="completed",to="refunded"} 0',
        );
        expect(output).not.toContain('from="cancelled"');
        expect(output).toContain('dcs_stripe_refunds_total{outcome="error"} 0');
        expect(output).toContain('dcs_mail_sent_total{outcome="skipped"} 0');
    });

    it('series API key mới hiện ở 0 cho lần scrape đầu, sau đó mới cộng số đã giữ lại', async () => {
        const series =
            'dcs_api_key_requests_total{key="dcs_live_ab12",route="/api/v1/sync/orders",status_code="429"}';
        metrics.apiKeyRequest('dcs_live_ab12', '/api/v1/sync/orders', '429');
        metrics.apiKeyRequest('dcs_live_ab12', '/api/v1/sync/orders', '429');
        expect(await metrics.render()).toContain(`${series} 0`);
        expect(await metrics.render()).toContain(`${series} 2`);

        metrics.apiKeyRequest('dcs_live_ab12', '/api/v1/sync/orders', '429');
        expect(await metrics.render()).toContain(`${series} 3`);
    });

    it('mỗi instance có registry riêng, không cộng dồn sang nhau', async () => {
        metrics.stripeRefund('error');
        const other = new MetricsService();
        expect(await other.render()).toContain('dcs_stripe_refunds_total{outcome="error"} 0');
    });
});
