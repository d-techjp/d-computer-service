/**
 * Số 請求書 của cấu hình: `DC-{YYYYMMDD giờ Tokyo}-{số thứ tự 4 chữ số}`.
 * Tiền tố "DC-" theo mẫu 請求書 cửa hàng đang dùng. Số thứ tự lấy từ sequence
 * toàn cục (không reset theo ngày) — đổi lại không bao giờ trùng, kể cả khi hai
 * nhân viên tạo cùng lúc.
 */
const CODE_PREFIX = 'DC';

const tokyoDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

export function buildPcBuildCode(now: Date, sequence: number): string {
    const ymd = tokyoDate.format(now).replace(/-/g, '');
    return `${CODE_PREFIX}-${ymd}-${String(sequence).padStart(4, '0')}`;
}
