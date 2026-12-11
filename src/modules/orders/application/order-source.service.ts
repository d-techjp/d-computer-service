import { Injectable } from '@nestjs/common';
import { OrdersRepository } from '../domain/orders.repository';
import type { Order } from '../entities/order.entity';
import type { OrderSource } from '../enums/order.enum';
import { assertSourceChangeable } from './order-source-policy';
import { OrdersService } from './orders.service';

/**
 * Sửa nguồn đơn (DT-7) — để nhân viên chữa lần chọn nhầm lúc lên đơn POS, không
 * thì thống kê theo nguồn sai vĩnh viễn. Tách khỏi `OrdersService` (đã vượt cỡ).
 *
 * Nguồn chỉ là nhãn thống kê, không đụng kho hay tiền nên không cần khoá dòng.
 */
@Injectable()
export class OrderSourceService {
    constructor(
        private readonly ordersService: OrdersService,
        private readonly ordersRepository: OrdersRepository,
    ) {}

    async update(id: string, source: OrderSource): Promise<Order> {
        const order = await this.ordersService.findOne(id);
        assertSourceChangeable(order.source, source);
        if (order.source === source) return order;
        order.source = source;
        return this.ordersRepository.save(order);
    }
}
