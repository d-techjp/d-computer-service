import { BadRequestException } from '@nestjs/common';

interface RestockLead {
    restockLeadMinMonths?: number | null;
    restockLeadMaxMonths?: number | null;
}

/**
 * Khoảng "dự kiến có hàng sau min–max tháng" sau khi gộp phần client gửi lên với
 * giá trị đang lưu (update là partial: chỉ gửi một đầu thì đầu kia lấy từ DB).
 * Không kiểm tra được bằng decorator trên DTO vì DTO không biết giá trị đang lưu.
 */
export function assertRestockLeadRange(incoming: RestockLead, stored: RestockLead = {}): void {
    const pick = (key: keyof RestockLead) =>
        incoming[key] !== undefined ? incoming[key] : stored[key];
    const min = pick('restockLeadMinMonths');
    const max = pick('restockLeadMaxMonths');

    if (min != null && max != null && min > max) {
        throw new BadRequestException(
            'Thời gian dự kiến có hàng: số tháng "từ" phải nhỏ hơn hoặc bằng số tháng "đến"',
        );
    }
}
