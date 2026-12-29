import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { OrderIdempotencyService } from '../../orders/application/order-idempotency.service';
import type { OrdersService } from '../../orders/application/orders.service';
import type { OrdersRepository } from '../../orders/domain/orders.repository';
import type { Order } from '../../orders/entities/order.entity';
import { PaymentMethod } from '../../orders/enums/order.enum';
import type { PaymentSettingsService } from '../../payment-settings/application/payment-settings.service';
import type { ProductVariantsService } from '../../products/application/product-variants.service';
import type { ProductVariant } from '../../products/entities/product-variant.entity';
import { ProductStatus } from '../../products/entities/product.entity';
import type { CartsRepository } from '../domain/carts.repository';
import type { PlaceOrderDto } from '../dto/place-order.dto';
import type { CartItem } from '../entities/cart-item.entity';
import type { Cart } from '../entities/cart.entity';
import { CartStatus } from '../enums/cart.enum';
import { CartsService } from './carts.service';
import { CheckoutService } from './checkout.service';

// Spec chỉ cần kiểu của các service này; module thật kéo theo TypeORM, Redis và gói ESM
jest.mock('../../orders/application/orders.service', () => ({ OrdersService: class {} }));
jest.mock('../../payment-settings/application/payment-settings.service', () => ({
    PaymentSettingsService: class {},
}));
jest.mock('../../products/application/product-variants.service', () => ({
    ProductVariantsService: class {},
}));

const CART_ID = 'cart-1';
const ADDRESS = { fullName: 'Yamada', phone: '09012345678', street: '1-1', province: 'Osaka' };
const DTO = {
    cartId: CART_ID,
    shippingAddress: ADDRESS,
    email: 'khach@example.jp',
    note: 'Giao buổi tối',
} as PlaceOrderDto;

function line(variantId: string, quantity: number, variant: Partial<ProductVariant> = {}) {
    const price = variant.price ?? 1000;
    return {
        id: `item-${variantId}`,
        cartId: CART_ID,
        variantId,
        quantity,
        addedUnitPrice: price,
        variant: {
            id: variantId,
            name: variantId,
            sku: variantId,
            price,
            compareAtPrice: null,
            stock: 10,
            trackInventory: true,
            isActive: true,
            product: { name: 'P', slug: 'p', status: ProductStatus.ACTIVE },
            ...variant,
        },
    } as CartItem;
}

/**
 * Dùng `CartsService` và `OrderIdempotencyService` thật trên kho giả, để kiểm tra
 * cả chuỗi "tra mã → đọc giỏ → tạo đơn → đóng giỏ" chứ không chỉ từng lời gọi.
 */
function setup(
    options: {
        items?: CartItem[];
        cart?: Partial<Cart>;
        codEnabled?: boolean;
        stripeTypes?: string[];
    } = {},
) {
    const cart = {
        id: CART_ID,
        userId: null,
        status: CartStatus.ACTIVE,
        orderId: null,
        items: options.items ?? [line('v-1', 2), line('v-2', 1, { price: 500 })],
        ...options.cart,
    } as Cart;
    const cartsRepository = {
        findById: (id: string) => Promise.resolve(id === cart.id ? cart : null),
        save: (saved: Cart) => Promise.resolve(saved),
    } as unknown as CartsRepository;

    const placedByKey = new Map<string, Order>();
    const ordersRepository = {
        findByIdempotencyKey: (key: string) => Promise.resolve(placedByKey.get(key) ?? null),
        isIdempotencyConflict: () => false,
    } as unknown as OrdersRepository;

    const create = jest.fn(
        (_dto: unknown, _userId: unknown, _pricing: unknown, opts: { idempotencyKey?: string }) => {
            const order = { id: `order-${create.mock.calls.length}` } as Order;
            if (opts.idempotencyKey) placedByKey.set(opts.idempotencyKey, order);
            return Promise.resolve(order);
        },
    );
    const paymentSettings = {
        effective: () =>
            Promise.resolve({
                codEnabled: options.codEnabled ?? true,
                stripePaymentMethodTypes: options.stripeTypes ?? ['card'],
                cardInstallmentsEnabled: false,
            }),
    };

    const service = new CheckoutService(
        new CartsService(cartsRepository, {} as ProductVariantsService),
        { create } as unknown as OrdersService,
        new OrderIdempotencyService(ordersRepository),
        paymentSettings as unknown as PaymentSettingsService,
    );
    return { service, cart, create };
}

describe('CheckoutService.placeOrder', () => {
    it('tạo đơn COD từ giỏ với tiền do server quyết định, rồi đóng giỏ', async () => {
        const { service, cart, create } = setup();

        const order = await service.placeOrder(DTO, { id: 'user-1' } as AuthenticatedUser);

        expect(create).toHaveBeenCalledWith(
            {
                items: [
                    { variantId: 'v-1', quantity: 2 },
                    { variantId: 'v-2', quantity: 1 },
                ],
                shippingAddress: ADDRESS,
                paymentMethod: PaymentMethod.COD,
                note: 'Giao buổi tối',
                customerEmail: 'khach@example.jp',
                locale: 'ja',
            },
            'user-1',
            { discount: 0, shippingFee: 0 },
            { idempotencyKey: undefined },
        );
        expect(cart).toMatchObject({ status: CartStatus.CONVERTED, orderId: order.id });
    });

    it('bỏ qua locale khách gửi lên: đơn storefront luôn là tiếng Nhật', async () => {
        const { service, create } = setup();

        await service.placeOrder({ ...DTO, locale: 'vi' });

        expect(create.mock.calls[0][0]).toMatchObject({ locale: 'ja' });
    });

    it('gửi lại cùng mã sau khi đơn đã đặt thì nhận lại đơn cũ, dù giỏ đã đóng', async () => {
        const { service, create } = setup();

        const first = await service.placeOrder(DTO, undefined, 'attempt-1');
        const retry = await service.placeOrder(DTO, undefined, 'attempt-1');

        expect(retry).toBe(first);
        expect(create).toHaveBeenCalledTimes(1);
    });

    it('giỏ đã đóng mà gửi mã khác thì 404, không tạo đơn thứ hai', async () => {
        const { service, create } = setup();
        await service.placeOrder(DTO, undefined, 'attempt-1');

        await expect(service.placeOrder(DTO, undefined, 'attempt-2')).rejects.toBeInstanceOf(
            NotFoundException,
        );
        expect(create).toHaveBeenCalledTimes(1);
    });

    it.each([
        [
            'thanh toán Stripe gọi nhầm sang POST /checkout',
            { dto: { ...DTO, paymentMethod: PaymentMethod.STRIPE } },
        ],
        ['cửa hàng đã tắt COD', { codEnabled: false }],
        ['giỏ trống', { items: [] }],
        ['giỏ có món hết hàng', { items: [line('v-1', 1, { stock: 0 })] }],
        ['giỏ có món không đủ số lượng', { items: [line('v-1', 5, { stock: 2 })] }],
        ['giỏ có biến thể đã tắt', { items: [line('v-1', 1, { isActive: false })] }],
    ])('%s thì 400, không tạo đơn và giỏ vẫn mở', async (_label, scenario) => {
        const { dto, ...options } = scenario as { dto?: PlaceOrderDto };
        const { service, cart, create } = setup(options);

        await expect(service.placeOrder(dto ?? DTO)).rejects.toBeInstanceOf(BadRequestException);
        expect(create).not.toHaveBeenCalled();
        expect(cart.status).toBe(CartStatus.ACTIVE);
    });

    it('giỏ của tài khoản khác thì 403', async () => {
        const { service, create } = setup({ cart: { userId: 'user-1' } });

        await expect(
            service.placeOrder(DTO, { id: 'user-2' } as AuthenticatedUser),
        ).rejects.toBeInstanceOf(ForbiddenException);
        expect(create).not.toHaveBeenCalled();
    });

    it('giá đổi sau khi thêm vào giỏ không chặn đặt hàng', async () => {
        const item = line('v-1', 1);
        item.addedUnitPrice = 900;
        const { service, create } = setup({ items: [item] });

        await service.placeOrder(DTO);

        expect(create).toHaveBeenCalledTimes(1);
    });

    it('tạo đơn lỗi (hết hàng dưới khoá) thì giỏ vẫn mở để khách sửa', async () => {
        const { service, cart, create } = setup();
        create.mockRejectedValueOnce(new BadRequestException('chỉ còn 1 sản phẩm'));

        await expect(service.placeOrder(DTO)).rejects.toThrow('chỉ còn 1');
        expect(cart.status).toBe(CartStatus.ACTIVE);
    });
});

describe('CheckoutService.placeOrderAwaitingPayment', () => {
    it('tạo đơn Stripe chờ thanh toán và CHƯA đóng giỏ', async () => {
        const { service, cart, create } = setup();

        await service.placeOrderAwaitingPayment(DTO);

        expect(create).toHaveBeenCalledWith(
            expect.objectContaining({ paymentMethod: PaymentMethod.STRIPE }),
            null,
            { discount: 0, shippingFee: 0 },
            { awaitingPayment: true },
        );
        expect(cart.status).toBe(CartStatus.ACTIVE);
    });

    it('tiền về thì đóng giỏ; giỏ đã thuộc đơn khác thì để nguyên', async () => {
        const { service, cart } = setup();

        await service.closeCartForPaidOrder(CART_ID, 'order-1');
        await service.closeCartForPaidOrder(CART_ID, 'order-2');

        expect(cart).toMatchObject({ status: CartStatus.CONVERTED, orderId: 'order-1' });
    });
});

describe('CheckoutService.preview', () => {
    const previewDto = { cartId: CART_ID, shippingAddress: ADDRESS };

    it('tính tiền từ giá hiện tại và chỉ liệt kê phương thức đang bật', async () => {
        const { service, cart, create } = setup();

        await expect(service.preview(previewDto)).resolves.toMatchObject({
            subtotal: 2500,
            discount: 0,
            shippingFee: 0,
            total: 2500,
            paymentMethods: [PaymentMethod.COD, PaymentMethod.STRIPE],
            canPlaceOrder: true,
        });
        expect(create).not.toHaveBeenCalled();
        expect(cart.status).toBe(CartStatus.ACTIVE);
    });

    it('tắt COD và Stripe thì không còn phương thức nào', async () => {
        const { service } = setup({ codEnabled: false, stripeTypes: [] });

        await expect(service.preview(previewDto)).resolves.toMatchObject({ paymentMethods: [] });
    });

    it('giỏ có món hết hàng thì báo không đặt được', async () => {
        const { service } = setup({ items: [line('v-1', 1, { stock: 0 })] });

        await expect(service.preview(previewDto)).resolves.toMatchObject({
            canPlaceOrder: false,
        });
    });
});
