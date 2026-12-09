import { BadRequestException } from '@nestjs/common';
import { OrderChannel } from '../enums/order.enum';

/**
 * Sản phẩm 取り寄せ品 (`isPriceOnRequest`) không bán qua kênh online: storefront
 * không hiện giá, khách phải liên hệ cửa hàng. Chặn ở đây — tầng tạo đơn — để
 * gọi thẳng API (`POST /orders`, checkout với giỏ có sẵn từ trước khi bật cờ)
 * cũng không lách được; giỏ hàng chỉ là lớp chặn sớm cho thông báo đẹp hơn.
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
            `Sản phẩm "${product.name}" là hàng đặt theo yêu cầu — vui lòng liên hệ cửa hàng để được báo giá`,
        );
    }
}
