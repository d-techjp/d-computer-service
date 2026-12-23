import type { Order } from '../../orders/entities/order.entity';
import {
    OrderChannel,
    OrderStatus,
    PaymentMethod,
    PaymentStatus,
} from '../../orders/enums/order.enum';
import {
    buildOrderPlacedMail,
    buildOrderStatusMail,
    buildShopNewOrderMail,
    buildShopRefundNeededMail,
    shopPhoneLine,
    type ShopInfo,
} from './order-mail.templates';

const shop: ShopInfo = {
    name: 'ディーテック株式会社',
    phone: '080-0000-0000',
    hotline: '06-0000-0000',
    address: 'Tokyo',
    email: 'support@example.com',
};

function makeOrder(overrides: Partial<Order> = {}): Order {
    return {
        id: 'order-1',
        code: 'DH20261017-ABC123',
        locale: 'ja',
        customerEmail: 'khach@example.com',
        channel: OrderChannel.ONLINE,
        status: OrderStatus.PENDING,
        paymentStatus: PaymentStatus.UNPAID,
        paymentMethod: PaymentMethod.COD,
        subtotal: 20000,
        discount: 0,
        shippingFee: 500,
        assemblyFee: 0,
        total: 20500,
        note: null,
        cancelReason: null,
        createdAt: new Date('2026-10-17T03:00:00Z'),
        shippingAddress: {
            fullName: 'Tran <b>Phuoc</b>',
            phone: '090-1234-5678',
            street: '1-2-3 Shibuya',
            province: 'Tokyo',
        },
        items: [
            {
                id: 'p1',
                parentItemId: null,
                productName: 'Combo Dell Vostro',
                variantName: null,
                quantity: 1,
                total: 20000,
            },
            {
                id: 'c1',
                parentItemId: 'p1',
                productName: 'Chuột không dây',
                variantName: null,
                quantity: 1,
                total: 0,
            },
        ],
        ...overrides,
    } as unknown as Order;
}

describe('order mail templates', () => {
    it('escape dữ liệu khách nhập trước khi đưa vào HTML', () => {
        const mail = buildOrderPlacedMail(makeOrder(), shop);
        expect(mail.html).toContain('Tran &lt;b&gt;Phuoc&lt;/b&gt;');
        expect(mail.html).not.toContain('<b>Phuoc</b>');
    });

    it('mail gửi khách luôn bằng tiếng Nhật dù đơn đặt ở locale vi', () => {
        const placed = buildOrderPlacedMail(makeOrder({ locale: 'vi' }), shop);
        expect(placed.subject).toContain('ご注文ありがとうございます');
        const shipped = buildOrderStatusMail(
            makeOrder({ locale: 'vi' }),
            OrderStatus.SHIPPING,
            shop,
        );
        expect(shipped?.subject).toContain('商品を発送しました');
    });

    it('đơn tại quầy: không có khối địa chỉ giao hàng, lời chào theo kiểu tại cửa hàng', () => {
        const mail = buildOrderPlacedMail(
            makeOrder({
                channel: OrderChannel.IN_STORE,
                paymentMethod: PaymentMethod.STRIPE_TERMINAL,
                paymentStatus: PaymentStatus.PAID,
            }),
            shop,
        );
        expect(mail.text).toContain('ご来店いただき');
        expect(mail.text).not.toContain('お届け先');
        expect(mail.html).not.toContain('お届け先');
        expect(mail.text).toContain('クレジットカード（店頭）');
    });

    it('liệt kê thành phần combo dưới dòng cha, tổng tiền định dạng yên', () => {
        const mail = buildOrderPlacedMail(makeOrder(), shop);
        expect(mail.text).toContain('- Combo Dell Vostro × 1  ¥20,000');
        expect(mail.text).toContain('・Chuột không dây × 1');
        expect(mail.text).toContain('¥20,500');
    });

    it('phí lắp ráp (đơn Build PC) chỉ hiện khi lớn hơn 0', () => {
        const plain = buildOrderPlacedMail(makeOrder(), shop);
        expect(plain.html).not.toContain('組立費');
        const build = buildOrderPlacedMail(makeOrder({ assemblyFee: 5000, total: 25500 }), shop);
        expect(build.html).toContain('組立費');
        expect(build.text).toContain('組立費: ¥5,000');
    });

    it('không gửi mail cho trạng thái nội bộ', () => {
        expect(buildOrderStatusMail(makeOrder(), OrderStatus.PROCESSING, shop)).toBeNull();
        expect(buildOrderStatusMail(makeOrder(), OrderStatus.SHIPPING, shop)).not.toBeNull();
    });

    it('đơn đã trả tiền bị huỷ thì báo sẽ hoàn tiền, kèm lý do', () => {
        const mail = buildOrderStatusMail(
            makeOrder({
                locale: 'vi',
                status: OrderStatus.CANCELLED,
                paymentStatus: PaymentStatus.PAID,
                cancelReason: 'Hết hàng',
            }),
            OrderStatus.CANCELLED,
            shop,
        );
        expect(mail?.text).toContain('理由: Hết hàng');
        expect(mail?.text).toContain('全額返金');
    });

    it('mail báo shop có link admin khi đã cấu hình', () => {
        const mail = buildShopNewOrderMail(
            makeOrder(),
            shop,
            'https://admin.example/orders/order-1',
        );
        expect(mail.subject).toBe(
            '[Đơn mới] DH20261017-ABC123 — ¥20,500 — Thanh toán khi nhận hàng',
        );
        expect(mail.html).toContain('https://admin.example/orders/order-1');
        expect(buildShopNewOrderMail(makeOrder(), shop, null).html).not.toContain('<a href');
    });

    it('mail báo shop cần hoàn tiền: nêu số tiền, lý do huỷ, mã Stripe và link admin', () => {
        const mail = buildShopRefundNeededMail(
            makeOrder({
                status: OrderStatus.CANCELLED,
                paymentStatus: PaymentStatus.PAID,
                cancelReason: 'Khách hàng huỷ đơn',
                stripePaymentIntentId: 'pi_123',
            }),
            shop,
            'https://admin.example/orders/order-1',
        );
        expect(mail.subject).toBe(
            '[Cần hoàn tiền] DH20261017-ABC123 — ¥20,500 — đơn đã thanh toán bị huỷ',
        );
        expect(mail.text).toContain('Lý do huỷ: Khách hàng huỷ đơn');
        expect(mail.text).toContain('Mã Stripe: pi_123');
        expect(mail.html).toContain('https://admin.example/orders/order-1');
    });

    it('footer có email hỗ trợ, bỏ dòng đó khi shop chưa nhập email', () => {
        const mail = buildOrderPlacedMail(makeOrder(), shop);
        expect(mail.html).toContain('support@example.com');
        expect(mail.text).toContain('support@example.com');

        const noEmail = buildOrderPlacedMail(makeOrder(), { ...shop, email: '' });
        expect(noEmail.text).not.toContain('support@example.com');
        expect(noEmail.html).not.toContain('<br><br>');
    });

    it('footer in cả hotline lẫn di động, thiếu số nào thì bỏ nhãn số đó', () => {
        expect(buildOrderPlacedMail(makeOrder(), shop).text).toContain(
            'TEL 06-0000-0000 / 携帯 080-0000-0000',
        );
        expect(shopPhoneLine({ phone: '080-0000-0000', hotline: '' })).toBe('TEL 080-0000-0000');
        expect(shopPhoneLine({ phone: '', hotline: '06-0000-0000' })).toBe('TEL 06-0000-0000');
        expect(shopPhoneLine({ phone: '', hotline: '' })).toBe('');
    });
});
