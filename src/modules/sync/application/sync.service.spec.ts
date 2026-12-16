import { BadRequestException } from '@nestjs/common';
import { decodeSyncCursor, encodeSyncCursor } from '../domain/sync-cursor';
import type { SyncFeedRepository } from '../domain/sync-feed.repository';
import { SyncQueryDto } from '../dto/sync-query.dto';
import { SyncService } from './sync.service';

const POSITION = {
    changedAt: '2026-12-16 10:00:00.123456+00',
    id: '0f8fad5b-d9cb-469f-a165-70867728950e',
};
const CURSOR = encodeSyncCursor(POSITION);

const setup = (slice: object) => {
    const findProducts = jest.fn(() => Promise.resolve({ rows: [], ...slice }));
    const service = new SyncService({ findProducts } as unknown as SyncFeedRepository);
    return { service, findProducts };
};

const query = (data: Partial<SyncQueryDto> = {}) => Object.assign(new SyncQueryDto(), data);

describe('SyncService', () => {
    it('trả total / page / limit và cursor của dòng cuối', async () => {
        const { service, findProducts } = setup({ last: POSITION, hasMore: true, total: 51 });
        const page = await service.listProducts(query({ page: 2, limit: 20 }));

        expect(findProducts).toHaveBeenCalledWith(expect.objectContaining({ page: 2, limit: 20 }));
        expect(page.meta).toMatchObject({ total: 51, page: 2, limit: 20, totalPages: 3 });
        expect(decodeSyncCursor(page.nextCursor as string)).toEqual(POSITION);
    });

    it('không có gì mới thì giữ nguyên cursor cũ', async () => {
        const { service } = setup({ last: null, hasMore: false, total: 0 });
        const page = await service.listProducts(query({ cursor: CURSOR }));
        expect(page).toMatchObject({ items: [], nextCursor: CURSOR, hasMore: false });
    });

    it('từ chối dùng page cùng cursor', async () => {
        const { service, findProducts } = setup({});
        await expect(
            service.listProducts(query({ cursor: CURSOR, page: 2 })),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(findProducts).not.toHaveBeenCalled();
    });
});
