import { BadRequestException, ConflictException, Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type Stripe from 'stripe';
import type { OrderIdempotencyService } from '../../orders/application/order-idempotency.service';
import type { OrdersService } from '../../orders/application/orders.service';
import type { Order } from '../../orders/entities/order.entity';
import {
    OrderChannel,
    OrderStatus,
    PaymentMethod,
    PaymentStatus,
    WALK_IN_CUSTOMER_NAME,
} from '../../orders/enums/order.enum';
import type { UsersService } from '../../users/application/users.service';
import type { StripeGateway } from '../infrastructure/stripe.gateway';
import type { PosStaffService } from './pos-staff.service';
import { PosTerminalService } from './pos-terminal.service';

// Spec chỉ cần kiểu của các service này; module thật kéo theo TypeORM, Redis, bcrypt và gói ESM
jest.mock('../../orders/application/order-idempotency.service', () => ({
    OrderIdempotencyService: class {},
}));
jest.mock('../../orders/application/orders.service', () => ({ OrdersService: class {} }));
jest.mock('../../users/application/users.service', () => ({ UsersService: class {} }));
jest.mock('../infrastructure/stripe.gateway', () => ({ StripeGateway: class {} }));
jest.mock('./pos-staff.service', () => ({ PosStaffService: class {} }));

Logger.overrideLogger(false);

const ITEMS = [{ variantId: 'v-1', quantity: 1 }];

function order(overrides: Partial<Order> = {}): Order {
    return {
        id: 'order-1',
        code: 'DH20261224-POS001',
        channel: OrderChannel.IN_STORE,
        status: OrderStatus.AWAITING_PAYMENT,
        paymentStatus: PaymentStatus.UNPAID,
        total: 12800,
        stripePaymentIntentId: null,
        ...overrides,
    } as Order;
}

const intent = (status: string, id = 'pi_1') =>
    ({
        id,
        status,
        metadata: { orderId: 'order-1', channel: OrderChannel.IN_STORE },
    }) as unknown as Stripe.PaymentIntent;

const completed = () =>
    order({
        status: OrderStatus.COMPLETED,
        paymentStatus: PaymentStatus.PAID,
        stripePaymentIntentId: 'pi_1',
    });

function setup(current: Order = order(), options: { defaultReader?: string; test?: boolean } = {}) {
    const stripe = {
        isTestMode: options.test ?? false,
        assertConfigured: jest.fn(),
        retrievePaymentIntent: jest.fn(),
        createPaymentIntent: jest.fn().mockResolvedValue(intent('requires_payment_method')),
        cancelPaymentIntent: jest.fn().mockResolvedValue({}),
        processPaymentIntent: jest.fn().mockResolvedValue({
            action: {
                status: 'in_progress',
                failure_message: null,
                process_payment_intent: { payment_intent: 'pi_1' },
            },
        }),
        retrieveReader: jest.fn().mockResolvedValue({ action: null }),
        cancelReaderAction: jest.fn().mockResolvedValue(undefined),
        refundPaymentIntent: jest.fn().mockResolvedValue({}),
        simulatePresentCard: jest.fn(),
    };
    const ordersService = {
        create: jest.fn().mockResolvedValue(current),
        findOne: jest.fn().mockResolvedValue(current),
        attachPaymentIntent: jest.fn().mockResolvedValue(current),
        confirmOnlinePayment: jest
            .fn()
            .mockResolvedValue({ outcome: 'confirmed', order: completed() }),
        cancelUnpaid: jest.fn().mockResolvedValue(order({ status: OrderStatus.CANCELLED })),
        markPaymentRefunded: jest
            .fn()
            .mockResolvedValue(order({ paymentStatus: PaymentStatus.REFUNDED })),
    };
    const idempotency = {
        run: jest.fn((_key: string | undefined, create: () => Promise<Order>) => create()),
    };
    const usersService = {
        findCustomer: jest.fn().mockResolvedValue({ id: 'customer-1' }),
        findOrCreateCustomerByPhone: jest
            .fn()
            .mockResolvedValue({ user: { id: 'customer-2', username: 'kh' }, created: false }),
    };
    const staff = { resolve: jest.fn().mockResolvedValue({ id: 'staff-1', name: 'An' }) };
    const config = {
        get: (_key: string, fallback: string) => options.defaultReader ?? fallback,
    };

    const service = new PosTerminalService(
        stripe as unknown as StripeGateway,
        ordersService as unknown as OrdersService,
        idempotency as unknown as OrderIdempotencyService,
        usersService as unknown as UsersService,
        staff as unknown as PosStaffService,
        config as unknown as ConfigService,
    );
    return { service, stripe, ordersService, idempotency, usersService };
}

describe('PosTerminalService.createOrder', () => {
    it('thu qua máy POS: đơn chờ thanh toán, kênh tại quầy, khách vãng lai', async () => {
        const { service, stripe, ordersService, usersService } = setup();

        await service.createOrder({ items: ITEMS }, 'actor-1');

        expect(stripe.assertConfigured).toHaveBeenCalled();
        expect(usersService.findOrCreateCustomerByPhone).not.toHaveBeenCalled();
        expect(ordersService.create).toHaveBeenCalledWith(
            expect.objectContaining({
                items: ITEMS,
                paymentMethod: PaymentMethod.STRIPE_TERMINAL,
                shippingAddress: expect.objectContaining({
                    fullName: WALK_IN_CUSTOMER_NAME,
                }) as unknown,
            }),
            null,
            { discount: 0, shippingFee: 0, assemblyFee: 0 },
            expect.objectContaining({
                awaitingPayment: true,
                channel: OrderChannel.IN_STORE,
                salesStaff: { id: 'staff-1', name: 'An' },
            }),
        );
    });

    it('tiền mặt: đơn không chờ thanh toán và không cần Stripe', async () => {
        const { service, stripe, ordersService } = setup();

        await service.createOrder(
            { items: ITEMS, paymentMethod: PaymentMethod.CASH, discount: 500 },
            'actor-1',
        );

        expect(stripe.assertConfigured).not.toHaveBeenCalled();
        expect(ordersService.create).toHaveBeenCalledWith(
            expect.objectContaining({ paymentMethod: PaymentMethod.CASH }),
            null,
            expect.objectContaining({ discount: 500 }),
            expect.objectContaining({ awaitingPayment: false }),
        );
    });

    it('có số điện thoại thì gắn đơn vào khách tìm/tạo theo số đó', async () => {
        const { service, ordersService, usersService } = setup();

        await service.createOrder({ items: ITEMS, customerPhone: '090-1234-5678' }, 'actor-1');

        expect(usersService.findOrCreateCustomerByPhone).toHaveBeenCalled();
        expect(ordersService.create).toHaveBeenCalledWith(
            expect.anything(),
            'customer-2',
            expect.anything(),
            expect.anything(),
        );
    });

    it('mã idempotency đi qua bộ chống trùng và được ghi lên đơn', async () => {
        const { service, ordersService, idempotency } = setup();
        const existing = order({ id: 'order-old' });
        idempotency.run.mockResolvedValue(existing);

        await expect(
            service.createOrder({ items: ITEMS }, 'actor-1', {
                idempotencyKey: 'pos-key-1',
            }),
        ).resolves.toBe(existing);
        expect(idempotency.run).toHaveBeenCalledWith('pos-key-1', expect.any(Function));
        expect(ordersService.create).not.toHaveBeenCalled();
    });
});

describe('PosTerminalService.collect', () => {
    it('tạo PaymentIntent đúng số tiền, gắn vào đơn rồi đẩy xuống máy', async () => {
        const { service, stripe, ordersService } = setup();

        const status = await service.collect('order-1', 'tmr_1');

        expect(stripe.createPaymentIntent).toHaveBeenCalledWith(
            expect.objectContaining({
                amount: 12800,
                currency: 'jpy',
                payment_method_types: ['card_present'],
                metadata: expect.objectContaining({
                    orderId: 'order-1',
                    channel: OrderChannel.IN_STORE,
                }) as unknown,
            }),
            'pos-payment-intent-order-1-first',
        );
        expect(ordersService.attachPaymentIntent).toHaveBeenCalledWith('order-1', 'pi_1');
        expect(stripe.processPaymentIntent).toHaveBeenCalledWith('tmr_1', 'pi_1');
        expect(status).toMatchObject({
            id: 'order-1',
            total: 12800,
            paymentIntentId: 'pi_1',
            readerId: 'tmr_1',
            readerAction: { status: 'in_progress', failureMessage: null },
        });
    });

    it('thẻ bị từ chối rồi thu lại thì dùng lại PaymentIntent cũ', async () => {
        const { service, stripe } = setup(order({ stripePaymentIntentId: 'pi_1' }));
        stripe.retrievePaymentIntent.mockResolvedValue(intent('requires_payment_method'));

        await service.collect('order-1', 'tmr_1');

        expect(stripe.createPaymentIntent).not.toHaveBeenCalled();
        expect(stripe.processPaymentIntent).toHaveBeenCalledWith('tmr_1', 'pi_1');
    });

    it('PaymentIntent cũ đã bị huỷ thì tạo cái mới với mã idempotency khác', async () => {
        const { service, stripe, ordersService } = setup(order({ stripePaymentIntentId: 'pi_0' }));
        stripe.retrievePaymentIntent.mockResolvedValue(intent('canceled', 'pi_0'));

        await service.collect('order-1', 'tmr_1');

        expect(stripe.createPaymentIntent).toHaveBeenCalledWith(
            expect.anything(),
            'pos-payment-intent-order-1-pi_0',
        );
        expect(ordersService.attachPaymentIntent).toHaveBeenCalledWith('order-1', 'pi_1');
    });

    it('khách đã trả xong mà webhook chưa tới thì chốt đơn, không thu lần hai', async () => {
        const { service, stripe, ordersService } = setup(order({ stripePaymentIntentId: 'pi_1' }));
        stripe.retrievePaymentIntent.mockResolvedValue(intent('succeeded'));

        const status = await service.collect('order-1', 'tmr_1');

        expect(ordersService.confirmOnlinePayment).toHaveBeenCalledWith('order-1', {
            paymentIntentId: 'pi_1',
        });
        expect(stripe.createPaymentIntent).not.toHaveBeenCalled();
        expect(stripe.processPaymentIntent).not.toHaveBeenCalled();
        expect(status).toMatchObject({
            status: OrderStatus.COMPLETED,
            paymentStatus: PaymentStatus.PAID,
        });
    });

    it('giao dịch trước còn đang xử lý thì 409, không đẩy thêm xuống máy', async () => {
        const { service, stripe } = setup(order({ stripePaymentIntentId: 'pi_1' }));
        stripe.retrievePaymentIntent.mockResolvedValue(intent('processing'));

        await expect(service.collect('order-1', 'tmr_1')).rejects.toBeInstanceOf(ConflictException);
        expect(stripe.processPaymentIntent).not.toHaveBeenCalled();
    });

    it.each([
        ['đơn không còn chờ thanh toán', order({ status: OrderStatus.COMPLETED }), 'tmr_1'],
        ['đơn không phải đơn tại quầy', order({ channel: OrderChannel.ONLINE }), 'tmr_1'],
        ['chưa chọn máy POS', order(), undefined],
        ['số tiền có phần lẻ', order({ total: 100.5 }), 'tmr_1'],
    ])('%s thì 400, không tạo giao dịch', async (_label, current, readerId) => {
        const { service, stripe } = setup(current);

        await expect(service.collect('order-1', readerId)).rejects.toBeInstanceOf(
            BadRequestException,
        );
        expect(stripe.createPaymentIntent).not.toHaveBeenCalled();
        expect(stripe.processPaymentIntent).not.toHaveBeenCalled();
    });

    it('không truyền máy thì dùng máy mặc định trong cấu hình', async () => {
        const { service, stripe } = setup(order(), { defaultReader: 'tmr_default' });

        await service.collect('order-1');

        expect(stripe.processPaymentIntent).toHaveBeenCalledWith('tmr_default', 'pi_1');
    });
});

describe('PosTerminalService.status', () => {
    it('đối soát với Stripe: PaymentIntent đã thành công thì chốt đơn', async () => {
        const { service, stripe, ordersService } = setup(order({ stripePaymentIntentId: 'pi_1' }));
        stripe.retrievePaymentIntent.mockResolvedValue(intent('succeeded'));

        const status = await service.status('order-1', 'tmr_1');

        expect(ordersService.confirmOnlinePayment).toHaveBeenCalled();
        expect(status).toMatchObject({ status: OrderStatus.COMPLETED, readerAction: null });
        expect(stripe.retrieveReader).not.toHaveBeenCalled();
    });

    it('chỉ báo thao tác của máy khi máy đang xử lý đúng giao dịch của đơn', async () => {
        const { service, stripe } = setup(order({ stripePaymentIntentId: 'pi_1' }));
        stripe.retrievePaymentIntent.mockResolvedValue(intent('requires_payment_method'));
        stripe.retrieveReader.mockResolvedValue({
            action: {
                status: 'failed',
                failure_message: 'Thẻ bị từ chối',
                process_payment_intent: { payment_intent: 'pi_other' },
            },
        });

        await expect(service.status('order-1', 'tmr_1')).resolves.toMatchObject({
            readerAction: null,
        });

        stripe.retrieveReader.mockResolvedValue({
            action: {
                status: 'failed',
                failure_message: 'Thẻ bị từ chối',
                process_payment_intent: { payment_intent: 'pi_1' },
            },
        });
        await expect(service.status('order-1', 'tmr_1')).resolves.toMatchObject({
            status: OrderStatus.AWAITING_PAYMENT,
            readerAction: { status: 'failed', failureMessage: 'Thẻ bị từ chối' },
        });
    });

    it('đơn đã chốt thì không gọi Stripe nữa', async () => {
        const { service, stripe } = setup(completed());

        await service.status('order-1', 'tmr_1');

        expect(stripe.retrievePaymentIntent).not.toHaveBeenCalled();
        expect(stripe.retrieveReader).not.toHaveBeenCalled();
    });
});

describe('PosTerminalService.cancelOrder', () => {
    it('huỷ đơn chưa trả tiền: dừng máy, huỷ PaymentIntent, huỷ đơn', async () => {
        const { service, stripe, ordersService } = setup(order({ stripePaymentIntentId: 'pi_1' }));
        stripe.retrievePaymentIntent.mockResolvedValue(intent('requires_payment_method'));

        const status = await service.cancelOrder('order-1', { readerId: 'tmr_1' });

        expect(stripe.cancelReaderAction).toHaveBeenCalledWith('tmr_1');
        expect(stripe.cancelPaymentIntent).toHaveBeenCalledWith('pi_1');
        expect(ordersService.cancelUnpaid).toHaveBeenCalledWith(
            'order-1',
            'Huỷ tại quầy',
            PaymentStatus.UNPAID,
        );
        expect(status.status).toBe(OrderStatus.CANCELLED);
    });

    it('khách đã trả tiền rồi thì không huỷ: chốt đơn và báo 409', async () => {
        const { service, stripe, ordersService } = setup(order({ stripePaymentIntentId: 'pi_1' }));
        stripe.retrievePaymentIntent.mockResolvedValue(intent('succeeded'));

        await expect(service.cancelOrder('order-1', {})).rejects.toBeInstanceOf(ConflictException);
        expect(ordersService.confirmOnlinePayment).toHaveBeenCalled();
        expect(stripe.cancelPaymentIntent).not.toHaveBeenCalled();
        expect(ordersService.cancelUnpaid).not.toHaveBeenCalled();
    });

    it('máy không có thao tác để huỷ (Stripe báo lỗi) thì vẫn huỷ được đơn', async () => {
        const { service, stripe, ordersService } = setup();
        stripe.cancelReaderAction.mockRejectedValue(new Error('no action'));

        await service.cancelOrder('order-1', { readerId: 'tmr_1', reason: 'Khách đổi ý' });

        expect(ordersService.cancelUnpaid).toHaveBeenCalledWith(
            'order-1',
            'Khách đổi ý',
            PaymentStatus.UNPAID,
        );
    });

    it('đơn đã hoàn tất thì không huỷ ở màn POS', async () => {
        const { service, ordersService } = setup(completed());

        await expect(service.cancelOrder('order-1', {})).rejects.toBeInstanceOf(
            BadRequestException,
        );
        expect(ordersService.cancelUnpaid).not.toHaveBeenCalled();
    });
});

describe('PosTerminalService.handleWebhookEvent', () => {
    const event = (type: string, object: Stripe.PaymentIntent) =>
        ({ type, data: { object } }) as unknown as Stripe.Event;

    it('payment_intent.succeeded của máy POS thì chốt đơn', async () => {
        const { service, ordersService } = setup();

        await expect(
            service.handleWebhookEvent(event('payment_intent.succeeded', intent('succeeded'))),
        ).resolves.toBe(true);
        expect(ordersService.confirmOnlinePayment).toHaveBeenCalledWith('order-1', {
            paymentIntentId: 'pi_1',
        });
    });

    it('PaymentIntent của Stripe Checkout (không có channel in_store) thì không đụng', async () => {
        const { service, ordersService } = setup();
        const checkoutIntent = {
            ...intent('succeeded'),
            metadata: { orderId: 'order-1' },
        } as unknown as Stripe.PaymentIntent;

        await expect(
            service.handleWebhookEvent(event('payment_intent.succeeded', checkoutIntent)),
        ).resolves.toBe(false);
        expect(ordersService.confirmOnlinePayment).not.toHaveBeenCalled();
    });

    it('sự kiện khác thì trả false để luồng checkout xử lý', async () => {
        const { service } = setup();

        await expect(
            service.handleWebhookEvent(event('checkout.session.completed', intent('succeeded'))),
        ).resolves.toBe(false);
    });

    it('đơn không nhận được tiền (đã huỷ / hết hàng) thì hoàn tiền rồi ghi đã hoàn', async () => {
        const { service, stripe, ordersService } = setup();
        ordersService.confirmOnlinePayment.mockResolvedValue({
            outcome: 'needs_refund',
            order: order({ status: OrderStatus.CANCELLED }),
        });

        await service.handleWebhookEvent(event('payment_intent.succeeded', intent('succeeded')));

        expect(stripe.refundPaymentIntent).toHaveBeenCalledWith('pi_1');
        expect(ordersService.markPaymentRefunded).toHaveBeenCalledWith('order-1');
    });

    it('PaymentIntent không gắn đơn nào thì bỏ qua', async () => {
        const { service, ordersService } = setup();
        const orphan = {
            ...intent('succeeded'),
            metadata: { channel: OrderChannel.IN_STORE },
        } as unknown as Stripe.PaymentIntent;

        await expect(
            service.handleWebhookEvent(event('payment_intent.succeeded', orphan)),
        ).resolves.toBe(true);
        expect(ordersService.confirmOnlinePayment).not.toHaveBeenCalled();
    });
});

describe('PosTerminalService.simulateTap', () => {
    it('khoá Stripe thật thì không cho giả lập chạm thẻ', async () => {
        const { service, stripe } = setup(order(), { test: false });

        await expect(service.simulateTap('order-1', 'tmr_1')).rejects.toBeInstanceOf(
            BadRequestException,
        );
        expect(stripe.simulatePresentCard).not.toHaveBeenCalled();
    });
});
