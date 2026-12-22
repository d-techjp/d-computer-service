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

    it('mỗi instance có registry riêng, không cộng dồn sang nhau', async () => {
        metrics.stripeRefund('error');
        const other = new MetricsService();
        expect(await other.render()).not.toContain('dcs_stripe_refunds_total{outcome="error"}');
    });
});
