import { BadRequestException } from '@nestjs/common';
import { OrderSource, STAFF_ORDER_SOURCES } from '../enums/order.enum';

/**
 * `website` là dấu hiệu khách tự đặt trên storefront, do hệ thống gán: không cho
 * đổi đi (mất dấu đơn web) và không cho đổi tới (đơn nhân viên giả làm đơn web).
 */
export function assertSourceChangeable(current: OrderSource, next: OrderSource): void {
    if (current === OrderSource.WEBSITE) {
        throw new BadRequestException('Đơn khách đặt trên website không đổi được nguồn');
    }
    if (!STAFF_ORDER_SOURCES.includes(next)) {
        throw new BadRequestException(`Không thể gán nguồn "${next}" cho đơn do nhân viên tạo`);
    }
}
