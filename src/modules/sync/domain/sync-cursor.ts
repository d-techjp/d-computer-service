import { BadRequestException } from '@nestjs/common';

/** Vị trí đã đọc tới trong luồng đồng bộ: mốc cập nhật + id của bản ghi cuối. */
export interface SyncPosition {
    /**
     * Giữ nguyên chuỗi Postgres in ra, KHÔNG đổi sang `Date`: Postgres lưu tới micro
     * giây còn `Date` chỉ tới mili giây, làm tròn là lặp hoặc sót bản ghi ở ranh giới trang.
     */
    changedAt: string;
    id: string;
}

const SEPARATOR = '|';
const TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?[+-]\d{2}(:\d{2})?$/;
const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export const encodeSyncCursor = ({ changedAt, id }: SyncPosition): string =>
    Buffer.from(`${changedAt}${SEPARATOR}${id}`).toString('base64url');

export const decodeSyncCursor = (cursor: string): SyncPosition => {
    const [changedAt = '', id = '', ...rest] = Buffer.from(cursor, 'base64url')
        .toString('utf8')
        .split(SEPARATOR);
    if (rest.length > 0 || !TIMESTAMP_PATTERN.test(changedAt) || !UUID_PATTERN.test(id)) {
        throw new BadRequestException('cursor không hợp lệ');
    }
    return { changedAt, id };
};
