import {
    BadGatewayException,
    BadRequestException,
    Logger,
    NotFoundException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type Stripe from 'stripe';
import type { CheckoutService } from '../../cart/application/checkout.service';
import type { OrdersService } from '../../orders/application/orders.service';
import type { Order } from '../../orders/entities/order.entity';
import { OrderStatus, PaymentStatus } from '../../orders/enums/order.enum';
import type { PaymentSettingsService } from '../../payment-settings/application/payment-settings.service';
import type { StripeCheckoutDto } from '../client/dto/stripe-checkout.dto';
import type { StripeGateway } from '../infrastructure/stripe.gateway';
import { StripeCheckoutService } from './stripe-checkout.service';

// Spec chỉ cần kiểu của các service này; module thật kéo theo TypeORM, Redis và gói ESM
jest.mock('../../cart/application/checkout.service', () => ({ CheckoutService: class {} }));
jest.mock('../../orders/application/orders.service', () => ({ OrdersService: class {} }));
jest.mock('../../payment-settings/application/payment-settings.service', () => ({
    PaymentSettingsService: class {},
}));
jest.mock('../infrastructure/stripe.gateway', () => ({ StripeGateway: class {} }));

Logger.overrideLogger(false);

const DTO = { cartId: 'cart-1' } as StripeCheckoutDto;

function order(overrides: Partial<Order> = {}): Order {
    return {
        id: 'order-1',
        code: 'DH20261224-ABC123',
        status: OrderStatus.AWAITING_PAYMENT,
        paymentStatus: PaymentStatus.UNPAID,
        locale: 'ja',
        customerEmail: 'khach@example.jp',
        subtotal: 3500,
        discount: 0,
        shippingFee: 0,
        total: 3500,
        stripeCheckoutSessionId: 'cs_1',
        items: [
            {
                id: 'i1',
                parentItemId: null,
                productName: 'PC',
                variantName: 'i5',
                unitPrice: 1500,
                quantity: 2,
                thumbnail: 'https://cdn.example.jp/pc.png',
            },
            {
                id: 'i2',
                parentItemId: null,
                productName: 'Chuột',
                variantName: null,
                unitPrice: 500,
                quantity: 1,
                thumbnail: '/local.png',
            },
            // Dòng con của combo: giá 0, không được thành line item
            { id: 'i3', parentItemId: 'i1', productName: 'RAM', unitPrice: 0, quantity: 2 },
        ],
        ...overrides,
    } as Order;
}

function session(overrides: Partial<Stripe.Checkout.Session> = {}): Stripe.Checkout.Session {
    return {
        id: 'cs_1',
        payment_status: 'paid',
        payment_intent: 'pi_1',
        metadata: { orderId: 'order-1', cartId: 'cart-1' },
        client_reference_id: 'order-1',
        ...overrides,
    } as Stripe.Checkout.Session;
}

const event = (type: string, object: Stripe.Checkout.Session) =>
    ({ type, data: { object } }) as unknown as Stripe.Event;

function setup(placed: Order = order(), stripeTypes: string[] = ['card', 'paypay']) {
    const stripe = {
        assertConfigured: jest.fn(),
        createCheckoutSession: jest
            .fn()
            .mockResolvedValue({ id: 'cs_1', url: 'https://checkout.stripe.com/c/cs_1' }),
        retrieveCheckoutSession: jest.fn(),
        refundPaymentIntent: jest.fn().mockResolvedValue({}),
    };
    const checkoutService = {
        placeOrderAwaitingPayment: jest.fn().mockResolvedValue(placed),
        closeCartForPaidOrder: jest.fn().mockResolvedValue(undefined),
    };
    const ordersService = {
        findOne: jest.fn().mockResolvedValue(placed),
        attachStripeSession: jest.fn().mockResolvedValue(placed),
        cancelUnpaid: jest.fn().mockResolvedValue(placed),
        confirmOnlinePayment: jest.fn().mockResolvedValue({ outcome: 'confirmed', order: placed }),
        markPaymentRefunded: jest
            .fn()
            .mockResolvedValue({ ...placed, paymentStatus: PaymentStatus.REFUNDED }),
    };
    const paymentSettings = {
        effective: jest.fn().mockResolvedValue({
            codEnabled: true,
            stripePaymentMethodTypes: stripeTypes,
            cardInstallmentsEnabled: false,
        }),
    };
    const config = {
        get: (key: string, fallback: unknown) =>
            key === 'storefront.url' ? 'https://shop.example.jp' : fallback,
    };

    const service = new StripeCheckoutService(
        stripe as unknown as StripeGateway,
        checkoutService as unknown as CheckoutService,
        ordersService as unknown as OrdersService,
        paymentSettings as unknown as PaymentSettingsService,
        config as unknown as ConfigService,
    );
    const sessionParams = () =>
        (
            stripe.createCheckoutSession.mock.calls as unknown[][]
        )[0][0] as Stripe.Checkout.SessionCreateParams;
    return { service, stripe, checkoutService, ordersService, sessionParams };
}

describe('StripeCheckoutService.startCheckout', () => {
    it('tạo đơn rồi tạo phiên Stripe đúng số tiền, gắn phiên vào đơn', async () => {
        const { service, stripe, ordersService, sessionParams } = setup();

        const result = await service.startCheckout(DTO);

        expect(result).toEqual({
            id: 'order-1',
            orderCode: 'DH20261224-ABC123',
            checkoutUrl: 'https://checkout.stripe.com/c/cs_1',
        });
        // Mã idempotency theo đơn: gọi trùng không sinh hai phiên thu tiền
        expect(stripe.createCheckoutSession).toHaveBeenCalledWith(
            expect.anything(),
            'checkout-session-order-1',
        );
        expect(ordersService.attachStripeSession).toHaveBeenCalledWith('order-1', 'cs_1');

        const params = sessionParams();
        expect(params).toMatchObject({
            mode: 'payment',
            currency: 'jpy',
            payment_method_types: ['card', 'paypay'],
            client_reference_id: 'order-1',
            metadata: { orderId: 'order-1', cartId: 'cart-1' },
            customer_email: 'khach@example.jp',
            success_url:
                'https://shop.example.jp/checkout/success?session_id={CHECKOUT_SESSION_ID}',
            cancel_url: 'https://shop.example.jp/checkout?payment=cancelled',
        });
        expect(params.line_items).toEqual([
            {
                quantity: 2,
                price_data: {
                    currency: 'jpy',
                    unit_amount: 1500,
                    product_data: { name: 'PC - i5', images: ['https://cdn.example.jp/pc.png'] },
                },
            },
            {
                quantity: 1,
                price_data: { currency: 'jpy', unit_amount: 500, product_data: { name: 'Chuột' } },
            },
        ]);
    });

    it('phí vận chuyển thành một dòng riêng', async () => {
        const { service, sessionParams } = setup(order({ shippingFee: 800, total: 4300 }));

        await service.startCheckout(DTO);

        expect(sessionParams().line_items?.at(-1)).toMatchObject({
            quantity: 1,
            price_data: { unit_amount: 800 },
        });
    });

    it('có giảm giá thì gộp thành một dòng bằng đúng tổng đơn', async () => {
        const { service, sessionParams } = setup(order({ discount: 500, total: 3000 }));

        await service.startCheckout(DTO);

        expect(sessionParams().line_items).toEqual([
            expect.objectContaining({
                quantity: 1,
                price_data: expect.objectContaining({ unit_amount: 3000 }) as unknown,
            }),
        ]);
    });

    it('tổng đơn lệch với các dòng hàng thì không thu tiền và huỷ đơn vừa tạo', async () => {
        const { service, stripe, ordersService } = setup(order({ total: 3600 }));

        await expect(service.startCheckout(DTO)).rejects.toThrow('không khớp');
        expect(stripe.createCheckoutSession).not.toHaveBeenCalled();
        expect(ordersService.cancelUnpaid).toHaveBeenCalledWith(
            'order-1',
            expect.any(String),
            PaymentStatus.UNPAID,
        );
    });

    it('số tiền có phần lẻ thì từ chối (JPY không có đơn vị nhỏ hơn 1 yên)', async () => {
        const { service, stripe } = setup(order({ total: 3500.5 }));

        await expect(service.startCheckout(DTO)).rejects.toThrow('có phần lẻ');
        expect(stripe.createCheckoutSession).not.toHaveBeenCalled();
    });

    it('admin tắt hết phương thức Stripe thì không tạo đơn', async () => {
        const { service, checkoutService } = setup(order(), []);

        await expect(service.startCheckout(DTO)).rejects.toBeInstanceOf(BadRequestException);
        expect(checkoutService.placeOrderAwaitingPayment).not.toHaveBeenCalled();
    });

    it('Stripe lỗi khi tạo phiên thì huỷ đơn và ném nguyên lỗi', async () => {
        const { service, stripe, ordersService } = setup();
        const failure = new BadGatewayException('Cổng thanh toán lỗi');
        stripe.createCheckoutSession.mockRejectedValue(failure);

        await expect(service.startCheckout(DTO)).rejects.toBe(failure);
        expect(ordersService.cancelUnpaid).toHaveBeenCalledWith(
            'order-1',
            'Không tạo được phiên thanh toán',
            PaymentStatus.UNPAID,
        );
        expect(ordersService.attachStripeSession).not.toHaveBeenCalled();
    });
});

describe('StripeCheckoutService.handleWebhookEvent', () => {
    it.each(['checkout.session.completed', 'checkout.session.async_payment_succeeded'])(
        '%s đã thu tiền thì chốt đơn và đóng giỏ',
        async (type) => {
            const { service, ordersService, checkoutService } = setup();

            await service.handleWebhookEvent(event(type, session()));

            expect(ordersService.confirmOnlinePayment).toHaveBeenCalledWith('order-1', {
                paymentIntentId: 'pi_1',
            });
            expect(checkoutService.closeCartForPaidOrder).toHaveBeenCalledWith('cart-1', 'order-1');
        },
    );

    it('phiên hoàn tất nhưng chưa thu được tiền (trả sau) thì chưa chốt đơn', async () => {
        const { service, ordersService } = setup();

        await service.handleWebhookEvent(
            event('checkout.session.completed', session({ payment_status: 'unpaid' })),
        );

        expect(ordersService.confirmOnlinePayment).not.toHaveBeenCalled();
    });

    it('phiên không gắn đơn nào thì bỏ qua', async () => {
        const { service, ordersService } = setup();

        await service.handleWebhookEvent(
            event(
                'checkout.session.completed',
                session({ metadata: {}, client_reference_id: null }),
            ),
        );

        expect(ordersService.confirmOnlinePayment).not.toHaveBeenCalled();
    });

    it('đọc PaymentIntent cả khi Stripe trả về dạng object', async () => {
        const { service, ordersService } = setup();

        await service.handleWebhookEvent(
            event(
                'checkout.session.completed',
                session({ payment_intent: { id: 'pi_obj' } as Stripe.PaymentIntent }),
            ),
        );

        expect(ordersService.confirmOnlinePayment).toHaveBeenCalledWith('order-1', {
            paymentIntentId: 'pi_obj',
        });
    });

    it('đơn không nhận được tiền (đã huỷ / hết hàng) thì hoàn tiền rồi ghi đã hoàn', async () => {
        const { service, stripe, ordersService, checkoutService } = setup();
        ordersService.confirmOnlinePayment.mockResolvedValue({
            outcome: 'needs_refund',
            order: order({ status: OrderStatus.CANCELLED }),
        });

        await service.handleWebhookEvent(event('checkout.session.completed', session()));

        expect(stripe.refundPaymentIntent).toHaveBeenCalledWith('pi_1');
        expect(ordersService.markPaymentRefunded).toHaveBeenCalledWith('order-1');
        expect(checkoutService.closeCartForPaidOrder).not.toHaveBeenCalled();
    });

    it('hoàn tiền lỗi thì ném ra để Stripe gửi lại, chưa ghi đã hoàn', async () => {
        const { service, stripe, ordersService } = setup();
        ordersService.confirmOnlinePayment.mockResolvedValue({
            outcome: 'needs_refund',
            order: order(),
        });
        stripe.refundPaymentIntent.mockRejectedValue(new BadGatewayException('lỗi'));

        await expect(
            service.handleWebhookEvent(event('checkout.session.completed', session())),
        ).rejects.toBeInstanceOf(BadGatewayException);
        expect(ordersService.markPaymentRefunded).not.toHaveBeenCalled();
    });

    it('cần hoàn tiền mà phiên không có PaymentIntent thì không gọi Stripe', async () => {
        const { service, stripe, ordersService } = setup();
        ordersService.confirmOnlinePayment.mockResolvedValue({
            outcome: 'needs_refund',
            order: order(),
        });

        await service.handleWebhookEvent(
            event('checkout.session.completed', session({ payment_intent: null })),
        );

        expect(stripe.refundPaymentIntent).not.toHaveBeenCalled();
        expect(ordersService.markPaymentRefunded).not.toHaveBeenCalled();
    });

    it('webhook gửi lại (đơn đã xử lý) thì không hoàn tiền, không đóng giỏ', async () => {
        const { service, stripe, ordersService, checkoutService } = setup();
        ordersService.confirmOnlinePayment.mockResolvedValue({
            outcome: 'ignored',
            order: order(),
        });

        await service.handleWebhookEvent(event('checkout.session.completed', session()));

        expect(stripe.refundPaymentIntent).not.toHaveBeenCalled();
        expect(checkoutService.closeCartForPaidOrder).not.toHaveBeenCalled();
    });

    it.each([
        ['checkout.session.expired', PaymentStatus.UNPAID],
        ['checkout.session.async_payment_failed', PaymentStatus.FAILED],
    ])('%s thì huỷ đơn đang chờ tiền', async (type, paymentStatus) => {
        const { service, ordersService } = setup();

        await service.handleWebhookEvent(event(type, session()));

        expect(ordersService.cancelUnpaid).toHaveBeenCalledWith(
            'order-1',
            expect.any(String),
            paymentStatus,
        );
        expect(ordersService.confirmOnlinePayment).not.toHaveBeenCalled();
    });

    it('sự kiện không đăng ký thì bỏ qua, không ném lỗi', async () => {
        const { service, ordersService } = setup();

        await expect(
            service.handleWebhookEvent(event('customer.created', session())),
        ).resolves.toBeUndefined();
        expect(ordersService.confirmOnlinePayment).not.toHaveBeenCalled();
        expect(ordersService.cancelUnpaid).not.toHaveBeenCalled();
    });
});

describe('StripeCheckoutService.syncSession', () => {
    it('phiên đã thu tiền thì chốt đơn và trả trạng thái mới', async () => {
        const { service, stripe, ordersService } = setup();
        stripe.retrieveCheckoutSession.mockResolvedValue(session());
        ordersService.confirmOnlinePayment.mockResolvedValue({
            outcome: 'confirmed',
            order: order({ status: OrderStatus.PENDING, paymentStatus: PaymentStatus.PAID }),
        });

        await expect(service.syncSession('cs_1')).resolves.toEqual({
            orderCode: 'DH20261224-ABC123',
            total: 3500,
            status: OrderStatus.PENDING,
            paymentStatus: PaymentStatus.PAID,
        });
    });

    it('phiên chưa thu tiền thì trả trạng thái hiện tại, không chốt đơn', async () => {
        const { service, stripe, ordersService } = setup();
        stripe.retrieveCheckoutSession.mockResolvedValue(session({ payment_status: 'unpaid' }));

        await expect(service.syncSession('cs_1')).resolves.toMatchObject({
            status: OrderStatus.AWAITING_PAYMENT,
            paymentStatus: PaymentStatus.UNPAID,
        });
        expect(ordersService.confirmOnlinePayment).not.toHaveBeenCalled();
    });

    it('phiên không phải của đơn đang gắn thì 404, không lộ đơn', async () => {
        const { service, stripe, ordersService } = setup();
        stripe.retrieveCheckoutSession.mockResolvedValue(session({ id: 'cs_other' }));

        await expect(service.syncSession('cs_other')).rejects.toBeInstanceOf(NotFoundException);
        expect(ordersService.confirmOnlinePayment).not.toHaveBeenCalled();
    });
});
