import { BadRequestException } from '@nestjs/common';
import { decodeSyncCursor, encodeSyncCursor } from './sync-cursor';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

describe('sync-cursor', () => {
    it.each([
        '2026-12-16 10:00:00.123456+00',
        '2026-12-16 10:00:00+00',
        '2026-12-16 15:30:00.1+05:30',
    ])('giữ nguyên mốc thời gian %s, không làm tròn micro giây', (changedAt) => {
        const position = { changedAt, id: ID };
        expect(decodeSyncCursor(encodeSyncCursor(position))).toEqual(position);
    });

    it.each([
        ['chuỗi rác', 'khong-phai-cursor'],
        ['thiếu id', Buffer.from('2026-12-16 10:00:00+00').toString('base64url')],
        ['id sai', Buffer.from('2026-12-16 10:00:00+00|1').toString('base64url')],
        ['thời gian sai', Buffer.from(`hom-nay|${ID}`).toString('base64url')],
        ['thừa phần', Buffer.from(`2026-12-16 10:00:00+00|${ID}|x`).toString('base64url')],
    ])('từ chối cursor hỏng: %s', (_label, cursor) => {
        expect(() => decodeSyncCursor(cursor)).toThrow(BadRequestException);
    });
});
