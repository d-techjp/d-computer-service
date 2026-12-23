import { BadRequestException } from '@nestjs/common';
import { parseIdempotencyKey } from './idempotency-key.util';

describe('parseIdempotencyKey', () => {
    it('trả undefined khi không gửi header', () => {
        expect(parseIdempotencyKey(undefined)).toBeUndefined();
        expect(parseIdempotencyKey('')).toBeUndefined();
    });

    it('nhận UUID', () => {
        const key = '6f1b8f0e-7c1d-4d5e-9a53-2d0f5c8f9b11';
        expect(parseIdempotencyKey(key)).toBe(key);
    });

    it.each(['short', 'có dấu cách 12345', 'a'.repeat(101), "abc'; DROP TABLE"])(
        'báo 400 với mã sai dạng: %s',
        (raw) => {
            expect(() => parseIdempotencyKey(raw)).toThrow(BadRequestException);
        },
    );
});
