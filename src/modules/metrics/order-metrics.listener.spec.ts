// @nestjs/event-emitter 12 là ESM, jest (CommonJS) không nạp được. Test chỉ cần logic đếm;
// việc listener được đăng ký thật đã kiểm bằng cách chạy app.
jest.mock('@nestjs/event-emitter', () => ({ OnEvent: () => () => undefined }));

import type { Repository } from 'typeorm';
import type { Order } from '../orders/entities/order.entity';
import { OrderStatus } from '../orders/enums/order.enum';
import { OrderPlacedEvent, OrderStatusChangedEvent } from '../orders/events/order.events';
import { MetricsService } from './application/metrics.service';
import { OrderMetricsListener } from './order-metrics.listener';

describe('OrderMetricsListener', () => {
    let metrics: MetricsService;
    let findOne: jest.Mock;
    let listener: OrderMetricsListener;

    beforeEach(() => {
        metrics = new MetricsService();
        findOne = jest.fn();
        listener = new OrderMetricsListener(metrics, { findOne } as unknown as Repository<Order>);
    });

    it('đếm đơn theo channel/source, chỉ đọc đúng 2 cột cần', async () => {
        findOne.mockResolvedValue({ id: 'o1', channel: 'in_store', source: 'store' });

        await listener.onPlaced(new OrderPlacedEvent('o1'));

        expect(findOne).toHaveBeenCalledWith({
            where: { id: 'o1' },
            select: { id: true, channel: true, source: true },
        });
        expect(await metrics.render()).toContain(
            'dcs_orders_placed_total{channel="in_store",source="store"} 1',
        );
    });

    it('lỗi đọc DB thì bỏ qua, không ném ra ngoài', async () => {
        findOne.mockRejectedValue(new Error('db down'));
        await expect(listener.onPlaced(new OrderPlacedEvent('o1'))).resolves.toBeUndefined();
    });

    it('đếm chuyển trạng thái từ sự kiện, không cần đọc DB', async () => {
        listener.onStatusChanged(
            new OrderStatusChangedEvent('o1', OrderStatus.AWAITING_PAYMENT, OrderStatus.CANCELLED),
        );
        expect(findOne).not.toHaveBeenCalled();
        expect(await metrics.render()).toContain(
            `dcs_order_status_changes_total{from="${OrderStatus.AWAITING_PAYMENT}",to="${OrderStatus.CANCELLED}"} 1`,
        );
    });
});
