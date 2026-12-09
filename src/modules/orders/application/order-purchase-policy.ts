import { BadRequestException } from '@nestjs/common';
import { OrderChannel } from '../enums/order.enum';

/**
 * Sản phẩm tick 取り寄せ品 (`isPriceOnRequest` — giá thương lượng) không bán qua kênh
 * online: storefront hiện 取り寄せ品 thay cho giá, khách phải liên hệ cửa hàng.
 * Sản phẩm KHÔNG tick thì bán bình thường theo giá đang lưu, kể cả ¥0.
 *
 * Chặn ở đây — tầng tạo đơn — để gọi thẳng API (`POST /orders`, checkout với giỏ
 * có sẵn từ trước khi bật cờ) cũng không lách được; giỏ hàng chỉ là lớp chặn sớm
 * cho thông báo đẹp hơn.
 *
 * Đơn tại quầy vẫn bán được: nhân viên đã báo giá trực tiếp cho khách và đơn lấy
 * giá đang lưu của biến thể.
 */
export function assertPurchasableOnChannel(
    product: { name: string; isPriceOnRequest: boolean },
    channel: OrderChannel,
): void {
    if (product.isPriceOnRequest && channel !== OrderChannel.IN_STORE) {
        throw new BadRequestException(
            `Sản phẩm "${product.name}" có giá thương lượng — vui lòng liên hệ cửa hàng để được báo giá`,
        );
    }
}
