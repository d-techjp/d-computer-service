import { BadRequestException } from '@nestjs/common';
import type { Order } from '../../orders/entities/order.entity';
import { PaymentMethod } from '../../orders/enums/order.enum';
import type { PosTerminalService } from '../../payments/application/pos-terminal.service';
import type { PcBuildsRepository } from '../domain/pc-builds.repository';
import type { PcBuild } from '../entities/pc-build.entity';
import { orderNoteOf, PcBuildOrderService, syncSnapshotPrices } from './pc-build-order.service';

// Service thật kéo theo cả OrdersService/Stripe SDK — ở đây chỉ cần token DI
jest.mock('../../payments/application/pos-terminal.service', () => ({
    PosTerminalService: class {},
}));

function makeBuild(overrides: Partial<PcBuild> = {}): PcBuild {
    return {
        id: 'build-1',
        code: 'DC-20261206-0001',
        name: 'Gaming i5',
        customerId: null,
        customerName: 'SCOTT LA',
        customerPhone: '090-1234-5678',
        customerAddress: '',
        assemblyFee: 5000,
        partsTotal: 30000,
        total: 35000,
        note: null,
        items: [
            { id: 'i1', variantId: 'v-cpu', sku: 'CPU-1', unitPrice: 20000, quantity: 1 },
            { id: 'i2', variantId: 'v-ram', sku: 'RAM-1', unitPrice: 5000, quantity: 2 },
        ],
        ...overrides,
    } as unknown as PcBuild;
}

const placedOrder = {
    id: 'order-1',
    code: 'DH20261206-0001',
    items: [
        { variantId: 'v-cpu', unitPrice: 21000, parentItemId: null },
        { variantId: 'v-ram', unitPrice: 5000, parentItemId: null },
    ],
} as unknown as Order;

function setup(build: PcBuild | null) {
    const repository = {
        findById: jest.fn().mockResolvedValue(build),
        saveWithItems: jest.fn().mockResolvedValue(build),
    };
    const pos = { createOrder: jest.fn().mockResolvedValue(placedOrder) };
    const service = new PcBuildOrderService(
        repository as unknown as PcBuildsRepository,
        pos as unknown as PosTerminalService,
    );
    return { service, repository, pos };
}

describe('PcBuildOrderService', () => {
    it('lên đơn qua luồng POS với linh kiện, khách và phí lắp ráp của cấu hình', async () => {
        const { service, pos } = setup(makeBuild());
        await service.createOrder('build-1', { paymentMethod: PaymentMethod.CASH }, 'staff-1');

        expect(pos.createOrder).toHaveBeenCalledWith(
            expect.objectContaining({
                customerName: 'SCOTT LA',
                customerPhone: '090-1234-5678',
                paymentMethod: PaymentMethod.CASH,
                items: [
                    { variantId: 'v-cpu', quantity: 1 },
                    { variantId: 'v-ram', quantity: 2 },
                ],
                note: 'Build PC DC-20261206-0001 — Gaming i5',
            }),
            'staff-1',
            { assemblyFee: 5000, pcBuildId: 'build-1' },
        );
    });

    it('chuyển nhân viên bán đã chọn; người tạo đơn vẫn là tài khoản đăng nhập', async () => {
        const { service, pos } = setup(makeBuild());
        await service.createOrder('build-1', { salesStaffId: 'staff-2' }, 'staff-1');

        expect(pos.createOrder).toHaveBeenCalledWith(
            expect.objectContaining({ salesStaffId: 'staff-2' }),
            'staff-1',
            expect.anything(),
        );
    });

    it('cập nhật đơn giá snapshot theo giá của đơn vừa chốt', async () => {
        const { service, repository } = setup(makeBuild());
        await service.createOrder('build-1', {}, 'staff-1');

        const [saved, items] = repository.saveWithItems.mock.calls[0] as [
            Partial<PcBuild>,
            { unitPrice: number }[],
        ];
        expect(saved).toMatchObject({
            partsTotal: 31000,
            total: 36000,
            updatedById: 'staff-1',
        });
        expect(saved).not.toHaveProperty('items');
        expect(items.map((item) => item.unitPrice)).toEqual([21000, 5000]);
    });

    it('cùng một cấu hình lên được nhiều đơn', async () => {
        const { service, pos } = setup(makeBuild());
        await service.createOrder('build-1', {}, 'staff-1');
        await service.createOrder('build-1', {}, 'staff-1');
        expect(pos.createOrder).toHaveBeenCalledTimes(2);
    });

    it('báo lỗi khi có linh kiện đã bị xoá hoặc cấu hình rỗng', async () => {
        const removed = makeBuild({
            items: [{ variantId: null, sku: 'GONE-1', unitPrice: 1, quantity: 1 }] as never,
        });
        await expect(setup(removed).service.createOrder('b', {}, 's')).rejects.toThrow('GONE-1');
        await expect(
            setup(makeBuild({ items: [] })).service.createOrder('b', {}, 's'),
        ).rejects.toBeInstanceOf(BadRequestException);
    });
});

describe('syncSnapshotPrices', () => {
    it('bỏ qua dòng con combo và giữ giá cũ khi không tìm thấy biến thể', () => {
        const result = syncSnapshotPrices(
            [
                { variantId: 'a', unitPrice: 100 },
                { variantId: 'b', unitPrice: 200 },
            ],
            [
                { variantId: 'a', unitPrice: 150, parentItemId: null },
                { variantId: 'b', unitPrice: 0, parentItemId: 'parent' },
            ],
        );
        expect(result.map((item) => item.unitPrice)).toEqual([150, 200]);
    });
});

describe('orderNoteOf', () => {
    it('mã cấu hình đứng đầu, ghi chú thêm xuống dòng, cắt ở 500 ký tự', () => {
        const build = { code: 'DC-1', name: 'PC' };
        expect(orderNoteOf(build, 'giao chiều')).toBe('Build PC DC-1 — PC\ngiao chiều');
        expect(orderNoteOf(build, 'x'.repeat(600))).toHaveLength(500);
    });
});
