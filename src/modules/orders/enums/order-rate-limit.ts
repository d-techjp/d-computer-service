import type { RateLimitRule } from '../../../common/guards/rate-limit.guard';

/**
 * Giới hạn đặt hàng của một IP, đếm CHUNG cho `POST /checkout` (COD) và
 * `POST /checkout/stripe`. Hai route này không cần đăng nhập: không chặn thì một
 * script đặt đơn COD liên tục sẽ trừ kho tới hết hàng và mỗi đơn gửi một mail cho shop.
 *
 * Để rộng tay (khách thật đặt 1–2 đơn): nhiều khách dùng mạng di động có thể ra chung
 * một IP, chặn nhầm khách đang trả tiền thì tệ hơn là để lọt vài đơn rác.
 */
export const PLACE_ORDER_RATE_LIMIT: RateLimitRule = {
    name: 'place-order',
    limit: 20,
    windowSeconds: 600,
};
