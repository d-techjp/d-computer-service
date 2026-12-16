export enum OrderStatus {
    /**
     * Đơn thanh toán online (Stripe) đã tạo nhưng khách chưa trả tiền. CHƯA trừ
     * kho — kho chỉ bị trừ khi Stripe báo thanh toán thành công, lúc đó đơn mới
     * sang `pending` như đơn COD. Không có trong `STOCK_RESERVED_STATUSES`.
     */
    AWAITING_PAYMENT = 'awaiting_payment',
    PENDING = 'pending',
    CONFIRMED = 'confirmed',
    PROCESSING = 'processing',
    SHIPPING = 'shipping',
    COMPLETED = 'completed',
    CANCELLED = 'cancelled',
    REFUNDED = 'refunded',
}

export enum PaymentStatus {
    UNPAID = 'unpaid',
    PAID = 'paid',
    REFUNDED = 'refunded',
    FAILED = 'failed',
}

export enum PaymentMethod {
    COD = 'cod',
    BANK_TRANSFER = 'bank_transfer',
    CREDIT_CARD = 'credit_card',
    E_WALLET = 'e_wallet',
    /** Stripe Checkout — khách chọn thẻ / ví / trả góp ngay trên trang của Stripe. */
    STRIPE = 'stripe',
    /** Quẹt/chạm thẻ trên máy POS Stripe Terminal tại quầy — chỉ dùng cho đơn `in_store`. */
    STRIPE_TERMINAL = 'stripe_terminal',
    /** Tiền mặt tại quầy — nhân viên xác nhận đã nhận tiền khi lên đơn. */
    CASH = 'cash',
}

/**
 * Phương thức dùng được cho đơn tại quầy. `cash`/`bank_transfer` là nhân viên tự
 * xác nhận đã nhận tiền (ra đơn `completed` + `paid` ngay); `stripe_terminal`
 * thì chờ máy POS báo tiền về.
 */
export const IN_STORE_PAYMENT_METHODS: readonly PaymentMethod[] = [
    PaymentMethod.STRIPE_TERMINAL,
    PaymentMethod.CASH,
    PaymentMethod.BANK_TRANSFER,
];

/** Chỉ có nghĩa khi khách đứng tại quầy — đơn web không được dùng. */
const IN_STORE_ONLY_PAYMENT_METHODS: readonly PaymentMethod[] = [
    PaymentMethod.STRIPE_TERMINAL,
    PaymentMethod.CASH,
];

/**
 * Phương thức thu tiền qua cổng thanh toán: đơn ra đời ở `awaiting_payment`,
 * CHƯA trừ kho, chỉ đi tiếp khi cổng báo đã nhận tiền (`confirmOnlinePayment`).
 */
export const GATEWAY_PAYMENT_METHODS: readonly PaymentMethod[] = [
    PaymentMethod.STRIPE,
    PaymentMethod.STRIPE_TERMINAL,
];

/** Nơi phát sinh đơn: khách tự đặt trên web, hay nhân viên lên đơn tại quầy. */
export enum OrderChannel {
    ONLINE = 'online',
    /**
     * Khách mua trực tiếp ở cửa hàng, nhận hàng ngay: không có giao hàng, và
     * trả tiền xong là đơn `completed` luôn, không đi qua các bước xử lý/giao.
     */
    IN_STORE = 'in_store',
}

/**
 * Khách tìm tới cửa hàng qua đâu (DT-7) — chỉ để thống kê, KHÔNG ảnh hưởng luồng
 * đơn. Khác `channel`: `channel` quyết định thanh toán/kho/giao hàng, còn một đơn
 * khách nhắn qua Facebook rồi nhân viên lên trên POS vẫn là `in_store`.
 */
export enum OrderSource {
    /** Khách tự đặt trên storefront — hệ thống tự gán, nhân viên không chọn được. */
    WEBSITE = 'website',
    STORE = 'store',
    FACEBOOK = 'facebook',
    TIKTOK = 'tiktok',
    OTHER = 'other',
}

/**
 * Nguồn nhân viên được chọn khi lên đơn / sửa đơn. Không có `website`: gắn nhãn
 * đó cho đơn nhân viên tạo sẽ làm lệch thống kê đơn khách tự đặt.
 */
export const STAFF_ORDER_SOURCES: readonly OrderSource[] = [
    OrderSource.STORE,
    OrderSource.FACEBOOK,
    OrderSource.TIKTOK,
    OrderSource.OTHER,
];

/** Nguồn mặc định khi bên tạo đơn không nói gì: web là `website`, tại quầy là `store`. */
export function defaultOrderSource(channel: OrderChannel): OrderSource {
    return channel === OrderChannel.IN_STORE ? OrderSource.STORE : OrderSource.WEBSITE;
}

export function isPaymentMethodAllowed(method: PaymentMethod, channel: OrderChannel): boolean {
    return channel === OrderChannel.IN_STORE
        ? IN_STORE_PAYMENT_METHODS.includes(method)
        : !IN_STORE_ONLY_PAYMENT_METHODS.includes(method);
}

/** Tên lưu vào đơn tại quầy khi khách không cho tên — nghĩa là "không có tên". */
export const WALK_IN_CUSTOMER_NAME = '店頭のお客様';

/** Ngôn ngữ storefront — quyết định ngôn ngữ email gửi khách và trang Stripe. */
export const ORDER_LOCALES = ['ja', 'vi'] as const;
export type OrderLocale = (typeof ORDER_LOCALES)[number];
export const DEFAULT_ORDER_LOCALE: OrderLocale = 'ja';

/**
 * Máy trạng thái đơn hàng: từ trạng thái hiện tại chỉ được chuyển sang các trạng thái liệt kê.
 * COMPLETED / REFUNDED là trạng thái kết thúc.
 *
 * AWAITING_PAYMENT -> PENDING cố ý KHÔNG nằm ở đây: bước đó chỉ webhook Stripe
 * được làm (`OrdersService.confirmOnlinePayment`, kèm trừ kho). Để trong bảng thì
 * admin bấm tay được, đơn chưa trả tiền sẽ đi tiếp mà kho không hề bị trừ.
 */
export const ORDER_STATUS_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
    [OrderStatus.AWAITING_PAYMENT]: [OrderStatus.CANCELLED],
    [OrderStatus.PENDING]: [OrderStatus.CONFIRMED, OrderStatus.CANCELLED],
    [OrderStatus.CONFIRMED]: [OrderStatus.PROCESSING, OrderStatus.CANCELLED],
    [OrderStatus.PROCESSING]: [OrderStatus.SHIPPING, OrderStatus.CANCELLED],
    [OrderStatus.SHIPPING]: [OrderStatus.COMPLETED, OrderStatus.CANCELLED],
    [OrderStatus.COMPLETED]: [OrderStatus.REFUNDED],
    [OrderStatus.CANCELLED]: [],
    [OrderStatus.REFUNDED]: [],
};

/** Các trạng thái mà hàng đã được trừ khỏi kho và cần hoàn lại khi huỷ. */
export const STOCK_RESERVED_STATUSES: readonly OrderStatus[] = [
    OrderStatus.PENDING,
    OrderStatus.CONFIRMED,
    OrderStatus.PROCESSING,
    OrderStatus.SHIPPING,
    OrderStatus.COMPLETED,
];
