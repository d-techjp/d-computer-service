import type { Order } from '../../orders/entities/order.entity';
import type { PcBuildOrderSummaryDto } from '../dto/pc-build-response.dto';

/** Đơn (chỉ cột tóm tắt) → DTO hiển thị trên màn Build PC */
export function orderSummaryOf(order: Order): PcBuildOrderSummaryDto {
    return {
        id: order.id,
        code: order.code,
        status: order.status,
        paymentStatus: order.paymentStatus,
        paymentMethod: order.paymentMethod,
        total: order.total,
        createdAt: order.createdAt,
    };
}
