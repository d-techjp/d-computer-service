import { BadRequestException } from '@nestjs/common';

export const IDEMPOTENCY_HEADER = 'Idempotency-Key';

const IDEMPOTENCY_KEY_PATTERN = /^[\w-]{8,100}$/;

/**
 * Đọc header `Idempotency-Key` của một lệnh ghi. Không gửi thì trả `undefined`
 * (lệnh chạy như thường); gửi sai dạng thì báo 400 thay vì lặng lẽ bỏ qua — bên gọi
 * tưởng đã được chống ghi trùng trong khi không phải.
 */
export function parseIdempotencyKey(raw: string | undefined): string | undefined {
    if (raw === undefined || raw === '') return undefined;
    if (!IDEMPOTENCY_KEY_PATTERN.test(raw)) {
        throw new BadRequestException(
            `Sai header ${IDEMPOTENCY_HEADER}: 8–100 ký tự chữ, số, gạch ngang`,
        );
    }
    return raw;
}
