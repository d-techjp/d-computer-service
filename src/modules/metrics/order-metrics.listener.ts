import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { Order } from '../orders/entities/order.entity';
import {
    ORDER_EVENTS,
    OrderPlacedEvent,
    OrderStatusChangedEvent,
} from '../orders/events/order.events';
import { MetricsService } from './application/metrics.service';

/**
 * Đếm đơn qua sự kiện của orders (sau commit) — orders không biết tới metrics.
 * Sự kiện chỉ mang id nên đọc lại channel/source, chỉ 2 cột đó.
 */
@Injectable()
export class OrderMetricsListener {
    private readonly logger = new Logger(OrderMetricsListener.name);

    constructor(
        private readonly metrics: MetricsService,
        @InjectRepository(Order) private readonly orders: Repository<Order>,
    ) {}

    @OnEvent(ORDER_EVENTS.PLACED, { async: true })
    async onPlaced(event: OrderPlacedEvent): Promise<void> {
        try {
            const order = await this.orders.findOne({
                where: { id: event.orderId },
                select: { id: true, channel: true, source: true },
            });
            if (order) this.metrics.orderPlaced(order.channel, order.source);
        } catch (error) {
            // Metric là việc phụ: lỗi ở đây không được ảnh hưởng gì tới đơn
            this.logger.warn(
                `Không đếm được đơn ${event.orderId}: ${error instanceof Error ? error.message : String(error)}`,
            );
        }
    }

    @OnEvent(ORDER_EVENTS.STATUS_CHANGED)
    onStatusChanged(event: OrderStatusChangedEvent): void {
        this.metrics.orderStatusChanged(event.from, event.to);
    }
}
