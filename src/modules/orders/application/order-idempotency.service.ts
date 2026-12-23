import { Injectable } from '@nestjs/common';
import { OrdersRepository } from '../domain/orders.repository';
import type { Order } from '../entities/order.entity';

/**
 * Chống tạo trùng đơn theo mã do bên gọi cấp (header `Idempotency-Key`).
 *
 * Mất mạng đúng lúc server trả kết quả thì bên gọi không biết đơn đã có chưa và
 * sẽ gửi lại. Gửi lại CÙNG mã thì nhận về đơn đã tạo: không trừ kho lần nữa,
 * không phát lại sự kiện (mail).
 */
@Injectable()
export class OrderIdempotencyService {
    constructor(private readonly ordersRepository: OrdersRepository) {}

    /**
     * `create` phải ghi `idempotencyKey` lên đơn nó tạo. Không có mã thì chạy như thường.
     *
     * Hai lệnh cùng mã chạy song song: cả hai đều qua bước tìm, lệnh sau thua ở
     * index duy nhất nên transaction của nó bị huỷ cả (kho không bị trừ), rồi nhận
     * về đơn của lệnh trước.
     */
    async run(idempotencyKey: string | undefined, create: () => Promise<Order>): Promise<Order> {
        if (!idempotencyKey) return create();

        const existing = await this.ordersRepository.findByIdempotencyKey(idempotencyKey);
        if (existing) return existing;

        try {
            return await create();
        } catch (error) {
            if (!this.ordersRepository.isIdempotencyConflict(error)) throw error;
            const winner = await this.ordersRepository.findByIdempotencyKey(idempotencyKey);
            if (!winner) throw error;
            return winner;
        }
    }
}
