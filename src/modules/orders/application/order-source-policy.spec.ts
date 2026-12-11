import { BadRequestException } from '@nestjs/common';
import { OrderChannel, OrderSource, defaultOrderSource } from '../enums/order.enum';
import { assertSourceChangeable } from './order-source-policy';

describe('defaultOrderSource', () => {
    it('đơn web tự gán website, đơn tại quầy mặc định cửa hàng', () => {
        expect(defaultOrderSource(OrderChannel.ONLINE)).toBe(OrderSource.WEBSITE);
        expect(defaultOrderSource(OrderChannel.IN_STORE)).toBe(OrderSource.STORE);
    });
});

describe('assertSourceChangeable', () => {
    it('đơn nhân viên tạo đổi được giữa các nguồn nhân viên', () => {
        expect(() => assertSourceChangeable(OrderSource.STORE, OrderSource.FACEBOOK)).not.toThrow();
        expect(() => assertSourceChangeable(OrderSource.TIKTOK, OrderSource.OTHER)).not.toThrow();
    });

    it('không đổi được nguồn của đơn website', () => {
        expect(() => assertSourceChangeable(OrderSource.WEBSITE, OrderSource.STORE)).toThrow(
            BadRequestException,
        );
    });

    it('không gán website cho đơn nhân viên tạo', () => {
        expect(() => assertSourceChangeable(OrderSource.STORE, OrderSource.WEBSITE)).toThrow(
            BadRequestException,
        );
    });
});
