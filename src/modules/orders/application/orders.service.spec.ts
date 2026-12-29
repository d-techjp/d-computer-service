import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import { PermissionCode } from '../../../common/enums/permission.enum';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import type { RecordMovementInput } from '../../inventory/domain/inventory.repository';
import {
    InventoryReasonCode,
    InventoryTransactionType,
} from '../../inventory/enums/inventory.enum';
import type { ProductBundlesService } from '../../products/application/product-bundles.service';
import type { ProductBundleItem } from '../../products/entities/product-bundle-item.entity';
import {
    BundleInventoryPolicy,
    type ProductVariant,
} from '../../products/entities/product-variant.entity';
import { ProductStatus } from '../../products/entities/product.entity';
import type { UserPermissionsService } from '../../rbac/user-permissions.service';
import type { OrdersRepository, OrdersUnitOfWork } from '../domain/orders.repository';
import type { CreateOrderDto } from '../dto/create-order.dto';
import type { OrderItem } from '../entities/order-item.entity';
import type { Order } from '../entities/order.entity';
import {
    OrderChannel,
    OrderSource,
    OrderStatus,
    PaymentMethod,
    PaymentStatus,
} from '../enums/order.enum';
import { ORDER_EVENTS } from '../events/order.events';
import { OrdersService } from './orders.service';

// Gói này chỉ phát hành dạng ESM, jest (CommonJS) không nạp được
jest.mock('@nestjs/event-emitter', () => ({ EventEmitter2: class {} }));
// Hai service này chỉ được gọi qua bản giả; module thật kéo theo Redis / TypeORM
jest.mock('../../rbac/user-permissions.service', () => ({ UserPermissionsService: class {} }));
jest.mock('../../products/application/product-bundles.service', () => ({
    ProductBundlesService: class {},
}));

const ADDRESS = { fullName: 'Yamada', phone: '09012345678', street: '1-1', province: 'Osaka' };

function variant(id: string, overrides: Partial<ProductVariant> = {}): ProductVariant {
    return {
        id,
        productId: `product-of-${id}`,
        name: `Bản ${id}`,
        sku: `SKU-${id}`,
        price: 1000,
        stock: 10,
        soldCount: 0,
        trackInventory: true,
        isActive: true,
        thumbnail: null,
        bundleInventoryPolicy: null,
        product: {
            name: `Sản phẩm ${id}`,
            status: ProductStatus.ACTIVE,
            isPriceOnRequest: false,
            thumbnail: null,
        },
        ...overrides,
    } as ProductVariant;
}

function bundleItem(
    bundleVariantId: string,
    componentVariantId: string,
    quantity: number,
    isOptional = false,
): ProductBundleItem {
    return { bundleVariantId, componentVariantId, quantity, isOptional } as ProductBundleItem;
}

/**
 * Kho và bảng đơn trong bộ nhớ, đứng sau `OrdersUnitOfWork`. Các bài test dưới đây
 * kiểm tra số tồn, sổ kho và trạng thái đơn SAU khi service chạy, không kiểm tra
 * service đã gọi hàm nào.
 */
function setup(
    variants: ProductVariant[],
    bundleItems: ProductBundleItem[] = [],
    permissions: PermissionCode[] = [],
) {
    const stock = new Map(variants.map((item) => [item.id, item]));
    const orders = new Map<string, Order>();
    const movements: RecordMovementInput[] = [];
    let sequence = 0;

    const uow: OrdersUnitOfWork = {
        lockVariants: (ids) =>
            Promise.resolve(
                new Map(
                    ids
                        .filter((id) => stock.has(id))
                        .map((id) => [id, stock.get(id) as ProductVariant]),
                ),
            ),
        findBundleItems: (ids) =>
            Promise.resolve(bundleItems.filter((item) => ids.includes(item.bundleVariantId))),
        saveVariant: (item) => Promise.resolve(item),
        refreshProductAggregates: () => Promise.resolve(),
        createOrderItem: (data) =>
            ({ id: `item-${(sequence += 1)}`, parentItemId: null, ...data }) as OrderItem,
        saveOrderItems: (items) => {
            for (const item of items) orders.get(item.orderId)?.items.push(item);
            return Promise.resolve(items);
        },
        createOrder: (data) => ({ ...data }) as Order,
        saveOrder: (order) => {
            order.id ??= `order-${(sequence += 1)}`;
            orders.set(order.id, order);
            return Promise.resolve(order);
        },
        lockOrder: (id) => Promise.resolve(orders.get(id) ?? null),
        codeExists: () => Promise.resolve(false),
        recordInventoryMovement: (data) => {
            movements.push(data);
            return Promise.resolve();
        },
    };

    const repository = {
        runTransaction: <T>(work: (unitOfWork: OrdersUnitOfWork) => Promise<T>) => work(uow),
        findById: (id: string) => Promise.resolve(orders.get(id) ?? null),
    } as unknown as OrdersRepository;
    const refreshBundlesContaining = jest.fn().mockResolvedValue(undefined);
    const emit = jest.fn();

    const service = new OrdersService(
        repository,
        { getByRoleCode: () => Promise.resolve(permissions) } as unknown as UserPermissionsService,
        { refreshBundlesContaining } as unknown as ProductBundlesService,
        { emit } as unknown as EventEmitter2,
    );

    const dto = (
        items: Array<[variantId: string, quantity: number]>,
        paymentMethod?: PaymentMethod,
    ): CreateOrderDto => ({
        items: items.map(([variantId, quantity]) => ({ variantId, quantity })),
        shippingAddress: ADDRESS,
        paymentMethod,
    });

    const stockOf = (id: string) => (stock.get(id) as ProductVariant).stock;
    const soldOf = (id: string) => (stock.get(id) as ProductVariant).soldCount;
    const emitted = () => emit.mock.calls.map((call: unknown[]) => call[0]);

    return { service, dto, stockOf, soldOf, movements, emitted, refreshBundlesContaining, stock };
}

const stripeOrder = (world: ReturnType<typeof setup>, items: Array<[string, number]>) =>
    world.service.create(world.dto(items, PaymentMethod.STRIPE), 'user-1', undefined, {
        awaitingPayment: true,
    });

describe('OrdersService.create', () => {
    it('đơn COD trừ kho, tăng đã bán, ghi sổ kho và tính tiền theo giá của server', async () => {
        const world = setup([variant('a', { price: 1500, stock: 5 }), variant('b', { stock: 2 })]);

        const order = await world.service.create(
            world.dto([
                ['a', 2],
                ['b', 1],
            ]),
            'user-1',
        );

        expect(order).toMatchObject({
            status: OrderStatus.PENDING,
            paymentStatus: PaymentStatus.UNPAID,
            paymentMethod: PaymentMethod.COD,
            channel: OrderChannel.ONLINE,
            source: OrderSource.WEBSITE,
            subtotal: 4000,
            total: 4000,
        });
        expect(world.stockOf('a')).toBe(3);
        expect(world.stockOf('b')).toBe(1);
        expect(world.soldOf('a')).toBe(2);
        expect(world.movements).toEqual([
            expect.objectContaining({
                variantId: 'a',
                type: InventoryTransactionType.OUT,
                reasonCode: InventoryReasonCode.ORDER_SALE,
                quantity: 2,
                stockBefore: 5,
                stockAfter: 3,
                referenceId: order.id,
            }),
            expect.objectContaining({ variantId: 'b', stockBefore: 2, stockAfter: 1 }),
        ]);
        expect(world.emitted()).toEqual([ORDER_EVENTS.PLACED]);
    });

    it('chụp tên, SKU và giá vào dòng đơn', async () => {
        const world = setup([variant('a', { price: 1500 })]);

        const order = await world.service.create(world.dto([['a', 3]]), null);

        expect(order.items).toEqual([
            expect.objectContaining({
                variantId: 'a',
                productName: 'Sản phẩm a',
                variantName: 'Bản a',
                sku: 'SKU-a',
                unitPrice: 1500,
                quantity: 3,
                total: 4500,
            }),
        ]);
    });

    it('cộng phí và trừ giảm giá do server truyền vào', async () => {
        const world = setup([variant('a')]);

        const order = await world.service.create(world.dto([['a', 2]]), null, {
            discount: 300,
            shippingFee: 500,
            assemblyFee: 1000,
        });

        expect(order).toMatchObject({ subtotal: 2000, discount: 300, total: 3200 });
    });

    it('giảm giá lớn hơn tiền hàng thì từ chối', async () => {
        const world = setup([variant('a')]);

        await expect(
            world.service.create(world.dto([['a', 1]]), null, { discount: 1001, shippingFee: 0 }),
        ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('không đủ hàng thì từ chối và không trừ món nào', async () => {
        const world = setup([variant('a', { stock: 5 }), variant('b', { stock: 1 })]);

        await expect(
            world.service.create(
                world.dto([
                    ['a', 1],
                    ['b', 2],
                ]),
                null,
            ),
        ).rejects.toThrow('chỉ còn 1');
        expect(world.movements).toEqual([]);
        expect(world.emitted()).toEqual([]);
    });

    it('biến thể không theo dõi kho thì bán được dù tồn bằng 0, không ghi sổ kho', async () => {
        const world = setup([variant('a', { stock: 0, trackInventory: false })]);

        await world.service.create(world.dto([['a', 4]]), null);

        expect(world.stockOf('a')).toBe(0);
        expect(world.soldOf('a')).toBe(4);
        expect(world.movements).toEqual([]);
    });

    it.each([
        ['biến thể không tồn tại', [], NotFoundException],
        ['biến thể đang tắt', [variant('a', { isActive: false })], BadRequestException],
        [
            'sản phẩm chưa mở bán',
            [variant('a', { product: { name: 'P', status: ProductStatus.DRAFT } as never })],
            BadRequestException,
        ],
        [
            'sản phẩm giá thương lượng trên kênh online',
            [
                variant('a', {
                    product: {
                        name: 'P',
                        status: ProductStatus.ACTIVE,
                        isPriceOnRequest: true,
                    } as never,
                }),
            ],
            BadRequestException,
        ],
    ])('từ chối %s', async (_label, variants, errorType) => {
        const world = setup(variants);

        await expect(world.service.create(world.dto([['a', 1]]), null)).rejects.toBeInstanceOf(
            errorType,
        );
    });

    it('đơn Stripe chờ thanh toán: kiểm tra đủ hàng nhưng chưa trừ kho, chưa báo đơn mới', async () => {
        const world = setup([variant('a', { stock: 5 })]);

        const order = await stripeOrder(world, [['a', 2]]);

        expect(order).toMatchObject({
            status: OrderStatus.AWAITING_PAYMENT,
            paymentStatus: PaymentStatus.UNPAID,
        });
        expect(world.stockOf('a')).toBe(5);
        expect(world.soldOf('a')).toBe(0);
        expect(world.movements).toEqual([]);
        expect(world.emitted()).toEqual([]);
        await expect(stripeOrder(world, [['a', 6]])).rejects.toThrow('chỉ còn 5');
    });

    it('phương thức qua cổng thanh toán phải đi cặp với awaitingPayment', async () => {
        const world = setup([variant('a')]);

        await expect(
            world.service.create(world.dto([['a', 1]], PaymentMethod.STRIPE), null),
        ).rejects.toBeInstanceOf(BadRequestException);
        await expect(
            world.service.create(world.dto([['a', 1]], PaymentMethod.COD), null, undefined, {
                awaitingPayment: true,
            }),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(world.stockOf('a')).toBe(10);
    });

    it('đơn web không dùng được tiền mặt, đơn tại quầy không dùng được COD', async () => {
        const world = setup([variant('a')]);

        await expect(
            world.service.create(world.dto([['a', 1]], PaymentMethod.CASH), null),
        ).rejects.toThrow('chỉ dùng cho đơn tại quầy');
        await expect(
            world.service.create(world.dto([['a', 1]], PaymentMethod.COD), null, undefined, {
                channel: OrderChannel.IN_STORE,
            }),
        ).rejects.toThrow('Đơn tại quầy không dùng được');
    });

    it('đơn tiền mặt tại quầy hoàn tất và đã thu tiền ngay, có trừ kho', async () => {
        const world = setup([variant('a', { stock: 3 })]);

        const order = await world.service.create(
            world.dto([['a', 1]], PaymentMethod.CASH),
            null,
            undefined,
            { channel: OrderChannel.IN_STORE, salesStaff: { id: 'staff-1', name: 'An' } },
        );

        expect(order).toMatchObject({
            status: OrderStatus.COMPLETED,
            paymentStatus: PaymentStatus.PAID,
            source: OrderSource.STORE,
            salesStaffId: 'staff-1',
            salesStaffName: 'An',
        });
        expect(order.paidAt).toBeInstanceOf(Date);
        expect(order.completedAt).toBeInstanceOf(Date);
        expect(world.stockOf('a')).toBe(2);
    });

    it('sản phẩm giá thương lượng vẫn bán được tại quầy', async () => {
        const product = { name: 'P', status: ProductStatus.ACTIVE, isPriceOnRequest: true };
        const world = setup([variant('a', { product: product as never })]);

        await expect(
            world.service.create(world.dto([['a', 1]], PaymentMethod.CASH), null, undefined, {
                channel: OrderChannel.IN_STORE,
            }),
        ).resolves.toMatchObject({ status: OrderStatus.COMPLETED });
    });
});

describe('OrdersService.create với combo', () => {
    const derived = { bundleInventoryPolicy: BundleInventoryPolicy.DERIVED_FROM_COMPONENTS };

    it('combo suy từ thành phần chỉ trừ kho thành phần, doanh thu nằm ở dòng cha', async () => {
        const world = setup(
            [
                variant('combo', { ...derived, price: 5000, stock: 99 }),
                variant('cpu', { stock: 10 }),
                variant('ram', { stock: 10 }),
            ],
            [bundleItem('combo', 'cpu', 1), bundleItem('combo', 'ram', 2)],
        );

        const order = await world.service.create(world.dto([['combo', 2]]), null);

        expect(world.stockOf('combo')).toBe(99);
        expect(world.stockOf('cpu')).toBe(8);
        expect(world.stockOf('ram')).toBe(6);
        expect(world.soldOf('combo')).toBe(2);
        expect(world.soldOf('cpu')).toBe(0);
        expect(order.total).toBe(10000);

        const [parent, ...children] = order.items;
        expect(parent).toMatchObject({ variantId: 'combo', unitPrice: 5000, total: 10000 });
        expect(children).toEqual([
            expect.objectContaining({
                variantId: 'cpu',
                parentItemId: parent.id,
                quantity: 2,
                unitPrice: 0,
                total: 0,
            }),
            expect.objectContaining({ variantId: 'ram', parentItemId: parent.id, quantity: 4 }),
        ]);
        expect(world.movements.map((movement) => movement.variantId)).toEqual(['cpu', 'ram']);
        expect(world.refreshBundlesContaining).toHaveBeenCalledWith(['cpu', 'ram']);
    });

    it('thành phần bắt buộc thiếu hàng thì từ chối cả đơn', async () => {
        const world = setup(
            [variant('combo', derived), variant('cpu', { stock: 1 })],
            [bundleItem('combo', 'cpu', 1)],
        );

        await expect(world.service.create(world.dto([['combo', 2]]), null)).rejects.toThrow(
            'không đủ hàng',
        );
    });

    it('quà tặng kèm hết hàng thì bỏ qua, đơn vẫn đặt được', async () => {
        const world = setup(
            [variant('combo', derived), variant('cpu'), variant('gift', { stock: 0 })],
            [bundleItem('combo', 'cpu', 1), bundleItem('combo', 'gift', 1, true)],
        );

        const order = await world.service.create(world.dto([['combo', 1]]), null);

        expect(order.items.map((item) => item.variantId)).toEqual(['combo', 'cpu']);
        expect(world.stockOf('gift')).toBe(0);
    });

    it('combo chưa khai thành phần thì từ chối', async () => {
        const world = setup([variant('combo', derived)]);

        await expect(world.service.create(world.dto([['combo', 1]]), null)).rejects.toThrow(
            'chưa khai thành phần',
        );
    });

    it('combo đóng sẵn (own_stock) trừ kho của chính nó', async () => {
        const world = setup([
            variant('kit', { bundleInventoryPolicy: BundleInventoryPolicy.OWN_STOCK, stock: 4 }),
        ]);

        const order = await world.service.create(world.dto([['kit', 1]]), null);

        expect(world.stockOf('kit')).toBe(3);
        expect(order.items).toHaveLength(1);
    });
});

describe('OrdersService.updateStatus', () => {
    it('huỷ đơn đã trừ kho thì hoàn kho, hoàn đã bán và ghi sổ kho', async () => {
        const world = setup([variant('a', { stock: 5 })]);
        const order = await world.service.create(world.dto([['a', 2]]), 'user-1');

        const cancelled = await world.service.updateStatus(
            order.id,
            OrderStatus.CANCELLED,
            'Khách đổi ý',
            'admin-1',
        );

        expect(cancelled).toMatchObject({
            status: OrderStatus.CANCELLED,
            cancelReason: 'Khách đổi ý',
        });
        expect(world.stockOf('a')).toBe(5);
        expect(world.soldOf('a')).toBe(0);
        expect(world.movements.at(-1)).toMatchObject({
            type: InventoryTransactionType.IN,
            reasonCode: InventoryReasonCode.ORDER_CANCELLED,
            quantity: 2,
            stockBefore: 3,
            stockAfter: 5,
            performedById: 'admin-1',
        });
        expect(world.emitted()).toEqual([ORDER_EVENTS.PLACED, ORDER_EVENTS.STATUS_CHANGED]);
    });

    it('huỷ đơn combo hoàn kho thành phần, không cộng kho cho dòng cha', async () => {
        const world = setup(
            [
                variant('combo', {
                    bundleInventoryPolicy: BundleInventoryPolicy.DERIVED_FROM_COMPONENTS,
                    stock: 7,
                }),
                variant('cpu', { stock: 10 }),
            ],
            [bundleItem('combo', 'cpu', 2)],
        );
        const order = await world.service.create(world.dto([['combo', 1]]), null);

        await world.service.updateStatus(order.id, OrderStatus.CANCELLED, 'Huỷ');

        expect(world.stockOf('cpu')).toBe(10);
        expect(world.stockOf('combo')).toBe(7);
        expect(world.soldOf('combo')).toBe(0);
        expect(world.refreshBundlesContaining).toHaveBeenLastCalledWith(['cpu']);
    });

    it('huỷ đơn còn chờ thanh toán thì không cộng kho (chưa từng trừ)', async () => {
        const world = setup([variant('a', { stock: 5 })]);
        const order = await stripeOrder(world, [['a', 2]]);

        await world.service.updateStatus(order.id, OrderStatus.CANCELLED, 'Huỷ');

        expect(world.stockOf('a')).toBe(5);
        expect(world.movements).toEqual([]);
    });

    it('huỷ đơn bắt buộc có lý do', async () => {
        const world = setup([variant('a')]);
        const order = await world.service.create(world.dto([['a', 1]]), null);

        await expect(world.service.updateStatus(order.id, OrderStatus.CANCELLED)).rejects.toThrow(
            'lý do',
        );
        expect(world.stockOf('a')).toBe(9);
    });

    it('chặn bước chuyển ngoài máy trạng thái', async () => {
        const world = setup([variant('a')]);
        const cod = await world.service.create(world.dto([['a', 1]]), null);
        const awaiting = await stripeOrder(world, [['a', 1]]);

        await expect(
            world.service.updateStatus(cod.id, OrderStatus.SHIPPING),
        ).rejects.toBeInstanceOf(BadRequestException);
        await expect(world.service.updateStatus(cod.id, OrderStatus.PENDING)).rejects.toThrow(
            'đã ở trạng thái',
        );
        // Chỉ webhook được đưa đơn chờ thanh toán đi tiếp, admin bấm tay thì kho không bị trừ
        await expect(
            world.service.updateStatus(awaiting.id, OrderStatus.PENDING),
        ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('đơn COD hoàn tất thì thành đã thu tiền', async () => {
        const world = setup([variant('a')]);
        const order = await world.service.create(world.dto([['a', 1]]), null);
        for (const status of [
            OrderStatus.CONFIRMED,
            OrderStatus.PROCESSING,
            OrderStatus.SHIPPING,
        ]) {
            await world.service.updateStatus(order.id, status);
        }

        const completed = await world.service.updateStatus(order.id, OrderStatus.COMPLETED);

        expect(completed.paymentStatus).toBe(PaymentStatus.PAID);
        expect(completed.completedAt).toBeInstanceOf(Date);
    });

    it('không tìm thấy đơn thì 404', async () => {
        const world = setup([]);

        await expect(
            world.service.updateStatus('missing', OrderStatus.CONFIRMED),
        ).rejects.toBeInstanceOf(NotFoundException);
    });
});

describe('OrdersService.cancelByCustomer', () => {
    const customer = (id: string) => ({ id, role: 'customer' }) as AuthenticatedUser;

    it('khách huỷ được đơn của mình khi còn chờ xác nhận', async () => {
        const world = setup([variant('a', { stock: 5 })]);
        const order = await world.service.create(world.dto([['a', 1]]), 'user-1');

        const cancelled = await world.service.cancelByCustomer(order.id, customer('user-1'));

        expect(cancelled.status).toBe(OrderStatus.CANCELLED);
        expect(world.stockOf('a')).toBe(5);
    });

    it('khách không huỷ được đơn của người khác', async () => {
        const world = setup([variant('a')]);
        const order = await world.service.create(world.dto([['a', 1]]), 'user-1');

        await expect(
            world.service.cancelByCustomer(order.id, customer('user-2')),
        ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('khách không huỷ được đơn đã xác nhận, người có quyền quản lý đơn thì được', async () => {
        const world = setup([variant('a')]);
        const order = await world.service.create(world.dto([['a', 1]]), 'user-1');
        await world.service.updateStatus(order.id, OrderStatus.CONFIRMED);

        await expect(
            world.service.cancelByCustomer(order.id, customer('user-1')),
        ).rejects.toBeInstanceOf(BadRequestException);

        const staffWorld = setup([variant('a')], [], [PermissionCode.ORDERS_MANAGE]);
        const staffOrder = await staffWorld.service.create(staffWorld.dto([['a', 1]]), 'user-1');
        await staffWorld.service.updateStatus(staffOrder.id, OrderStatus.CONFIRMED);
        await expect(
            staffWorld.service.cancelByCustomer(staffOrder.id, customer('staff-9')),
        ).resolves.toMatchObject({ status: OrderStatus.CANCELLED });
    });
});

describe('OrdersService.confirmOnlinePayment', () => {
    it('tiền về thì trừ kho, đơn sang chờ xác nhận và đã thu tiền', async () => {
        const world = setup([variant('a', { stock: 5 })]);
        const order = await stripeOrder(world, [['a', 2]]);

        const result = await world.service.confirmOnlinePayment(order.id, {
            paymentIntentId: 'pi_1',
        });

        expect(result.outcome).toBe('confirmed');
        expect(result.order).toMatchObject({
            status: OrderStatus.PENDING,
            paymentStatus: PaymentStatus.PAID,
            stripePaymentIntentId: 'pi_1',
        });
        expect(result.order.paidAt).toBeInstanceOf(Date);
        expect(world.stockOf('a')).toBe(3);
        expect(world.soldOf('a')).toBe(2);
        expect(world.movements).toEqual([
            expect.objectContaining({ variantId: 'a', quantity: 2, stockBefore: 5, stockAfter: 3 }),
        ]);
        expect(world.emitted()).toEqual([ORDER_EVENTS.PLACED]);
    });

    it('webhook gửi lại thì không trừ kho lần hai', async () => {
        const world = setup([variant('a', { stock: 5 })]);
        const order = await stripeOrder(world, [['a', 2]]);
        await world.service.confirmOnlinePayment(order.id, { paymentIntentId: 'pi_1' });

        const replay = await world.service.confirmOnlinePayment(order.id, {
            paymentIntentId: 'pi_1',
        });

        expect(replay.outcome).toBe('ignored');
        expect(world.stockOf('a')).toBe(3);
        expect(world.movements).toHaveLength(1);
        expect(world.emitted()).toEqual([ORDER_EVENTS.PLACED]);
    });

    it('đơn tại quầy thì hoàn tất luôn khi tiền về', async () => {
        const world = setup([variant('a')]);
        const order = await world.service.create(
            world.dto([['a', 1]], PaymentMethod.STRIPE_TERMINAL),
            null,
            undefined,
            { awaitingPayment: true, channel: OrderChannel.IN_STORE },
        );

        const { order: paid } = await world.service.confirmOnlinePayment(order.id, {
            paymentIntentId: 'pi_pos',
        });

        expect(paid.status).toBe(OrderStatus.COMPLETED);
        expect(paid.completedAt).toBe(paid.paidAt);
    });

    it('hết hàng lúc tiền về thì huỷ đơn, không trừ món nào và yêu cầu hoàn tiền', async () => {
        const world = setup([variant('a', { stock: 5 }), variant('b', { stock: 1 })]);
        const order = await stripeOrder(world, [
            ['a', 1],
            ['b', 1],
        ]);
        // Người khác mua mất món cuối trong lúc khách đang trả tiền
        (world.stock.get('b') as ProductVariant).stock = 0;

        const result = await world.service.confirmOnlinePayment(order.id, {
            paymentIntentId: 'pi_1',
        });

        expect(result.outcome).toBe('needs_refund');
        expect(result.order).toMatchObject({
            status: OrderStatus.CANCELLED,
            paymentStatus: PaymentStatus.PAID,
            paidAt: null,
        });
        expect(result.order.cancelReason).toContain('Hết hàng');
        expect(world.stockOf('a')).toBe(5);
        expect(world.movements).toEqual([]);
        expect(world.emitted()).toEqual([ORDER_EVENTS.STATUS_CHANGED]);
    });

    it('đơn đã huỷ trước khi tiền về thì yêu cầu hoàn tiền, không trừ kho', async () => {
        const world = setup([variant('a', { stock: 5 })]);
        const order = await stripeOrder(world, [['a', 1]]);
        await world.service.cancelUnpaid(order.id, 'Hết thời gian', PaymentStatus.UNPAID);

        const result = await world.service.confirmOnlinePayment(order.id, {
            paymentIntentId: 'pi_late',
        });

        expect(result.outcome).toBe('needs_refund');
        expect(result.order).toMatchObject({
            status: OrderStatus.CANCELLED,
            paymentStatus: PaymentStatus.PAID,
            stripePaymentIntentId: 'pi_late',
        });
        expect(world.stockOf('a')).toBe(5);
    });

    it('đã hoàn tiền rồi thì webhook gửi lại không làm gì', async () => {
        const world = setup([variant('a')]);
        const order = await stripeOrder(world, [['a', 1]]);
        await world.service.cancelUnpaid(order.id, 'Hết thời gian', PaymentStatus.UNPAID);
        await world.service.confirmOnlinePayment(order.id, { paymentIntentId: 'pi_late' });
        await world.service.markPaymentRefunded(order.id);

        const replay = await world.service.confirmOnlinePayment(order.id, {
            paymentIntentId: 'pi_late',
        });

        expect(replay.outcome).toBe('ignored');
        expect(replay.order.paymentStatus).toBe(PaymentStatus.REFUNDED);
    });

    it('đơn đã thu tiền rồi mới bị huỷ thì không tự hoàn tiền', async () => {
        const world = setup([variant('a', { stock: 5 })]);
        const order = await stripeOrder(world, [['a', 1]]);
        await world.service.confirmOnlinePayment(order.id, { paymentIntentId: 'pi_1' });
        await world.service.updateStatus(order.id, OrderStatus.CANCELLED, 'Khách đổi ý');

        const replay = await world.service.confirmOnlinePayment(order.id, {
            paymentIntentId: 'pi_1',
        });

        expect(replay.outcome).toBe('ignored');
        expect(world.stockOf('a')).toBe(5);
    });

    it('đơn combo: trừ kho ở thành phần, đã bán ở dòng cha', async () => {
        const world = setup(
            [
                variant('combo', {
                    bundleInventoryPolicy: BundleInventoryPolicy.DERIVED_FROM_COMPONENTS,
                    stock: 9,
                }),
                variant('cpu', { stock: 10 }),
            ],
            [bundleItem('combo', 'cpu', 2)],
        );
        const order = await stripeOrder(world, [['combo', 1]]);

        const result = await world.service.confirmOnlinePayment(order.id, {
            paymentIntentId: 'pi_1',
        });

        expect(result.outcome).toBe('confirmed');
        expect(world.stockOf('cpu')).toBe(8);
        expect(world.stockOf('combo')).toBe(9);
        expect(world.soldOf('combo')).toBe(1);
        expect(world.soldOf('cpu')).toBe(0);
        expect(world.refreshBundlesContaining).toHaveBeenLastCalledWith(['cpu']);
    });
});

describe('OrdersService.cancelUnpaid', () => {
    it('huỷ đơn đang chờ tiền và ghi trạng thái thanh toán được truyền vào', async () => {
        const world = setup([variant('a')]);
        const order = await stripeOrder(world, [['a', 1]]);

        const cancelled = await world.service.cancelUnpaid(
            order.id,
            'Thanh toán không thành công',
            PaymentStatus.FAILED,
        );

        expect(cancelled).toMatchObject({
            status: OrderStatus.CANCELLED,
            paymentStatus: PaymentStatus.FAILED,
            cancelReason: 'Thanh toán không thành công',
        });
    });

    it('đơn đã trả tiền thì để nguyên (sự kiện hết hạn tới sau sự kiện thanh toán)', async () => {
        const world = setup([variant('a', { stock: 5 })]);
        const order = await stripeOrder(world, [['a', 1]]);
        await world.service.confirmOnlinePayment(order.id, { paymentIntentId: 'pi_1' });

        const untouched = await world.service.cancelUnpaid(
            order.id,
            'Hết thời gian',
            PaymentStatus.UNPAID,
        );

        expect(untouched).toMatchObject({
            status: OrderStatus.PENDING,
            paymentStatus: PaymentStatus.PAID,
        });
        expect(world.stockOf('a')).toBe(4);
    });
});
