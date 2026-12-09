import { BadRequestException } from '@nestjs/common';
import { OrderChannel } from '../enums/order.enum';
import { assertPurchasableOnChannel } from './order-purchase-policy';

describe('assertPurchasableOnChannel', () => {
    const onRequest = { name: 'PC đặt riêng', isPriceOnRequest: true };
    const normal = { name: 'Chuột', isPriceOnRequest: false };

    it('chặn đặt online sản phẩm 取り寄せ品', () => {
        expect(() => assertPurchasableOnChannel(onRequest, OrderChannel.ONLINE)).toThrow(
            BadRequestException,
        );
        expect(() => assertPurchasableOnChannel(onRequest, OrderChannel.ONLINE)).toThrow(
            'PC đặt riêng',
        );
    });

    it('vẫn cho bán tại quầy', () => {
        expect(() => assertPurchasableOnChannel(onRequest, OrderChannel.IN_STORE)).not.toThrow();
    });

    it('không ảnh hưởng sản phẩm thường ở mọi kênh', () => {
        for (const channel of Object.values(OrderChannel)) {
            expect(() => assertPurchasableOnChannel(normal, channel)).not.toThrow();
        }
    });
});
