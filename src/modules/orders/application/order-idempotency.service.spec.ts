import type { OrdersRepository } from '../domain/orders.repository';
import type { Order } from '../entities/order.entity';
import { OrderIdempotencyService } from './order-idempotency.service';

const KEY = 'pos-attempt-0001';
const CONFLICT = new Error('duplicate key value violates unique constraint');
const order = (id: string) => ({ id }) as Order;

function setup(found: Array<Order | null>) {
    const findByIdempotencyKey = jest.fn();
    for (const result of found) findByIdempotencyKey.mockResolvedValueOnce(result);
    const repository = {
        findByIdempotencyKey,
        isIdempotencyConflict: (error: unknown) => error === CONFLICT,
    } as unknown as OrdersRepository;
    return { service: new OrderIdempotencyService(repository), findByIdempotencyKey };
}

describe('OrderIdempotencyService', () => {
    it('không có mã thì tạo đơn như thường, không tra cứu', async () => {
        const { service, findByIdempotencyKey } = setup([]);
        const create = jest.fn().mockResolvedValue(order('new'));

        await expect(service.run(undefined, create)).resolves.toEqual(order('new'));
        expect(findByIdempotencyKey).not.toHaveBeenCalled();
    });

    it('mã chưa dùng thì tạo đơn', async () => {
        const { service } = setup([null]);
        const create = jest.fn().mockResolvedValue(order('new'));

        await expect(service.run(KEY, create)).resolves.toEqual(order('new'));
        expect(create).toHaveBeenCalledTimes(1);
    });

    it('gửi lại cùng mã thì trả đơn cũ, không tạo thêm', async () => {
        const { service } = setup([order('old')]);
        const create = jest.fn();

        await expect(service.run(KEY, create)).resolves.toEqual(order('old'));
        expect(create).not.toHaveBeenCalled();
    });

    it('thua lệnh chạy song song ở index duy nhất thì trả đơn của lệnh kia', async () => {
        const { service } = setup([null, order('winner')]);
        const create = jest.fn().mockRejectedValue(CONFLICT);

        await expect(service.run(KEY, create)).resolves.toEqual(order('winner'));
    });

    it('lỗi khác (hết hàng, trùng mã đơn…) thì ném nguyên lỗi', async () => {
        const { service } = setup([null]);
        const failure = new Error('Không đủ hàng');

        await expect(service.run(KEY, jest.fn().mockRejectedValue(failure))).rejects.toBe(failure);
    });
});
