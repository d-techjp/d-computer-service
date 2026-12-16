import { BadRequestException, Injectable } from '@nestjs/common';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import { decodeSyncCursor, encodeSyncCursor } from '../domain/sync-cursor';
import {
    type SyncCriteria,
    SyncFeedRepository,
    type SyncSlice,
} from '../domain/sync-feed.repository';
import { toSyncInventory, toSyncOrder, toSyncProduct } from '../domain/sync.mapper';
import type { SyncInventoryDto, SyncProductDto } from '../dto/sync-catalog.dto';
import type { SyncOrderDto } from '../dto/sync-order.dto';
import type { SyncPageDto } from '../dto/sync-page.dto';
import type { SyncQueryDto } from '../dto/sync-query.dto';

@Injectable()
export class SyncService {
    constructor(private readonly feed: SyncFeedRepository) {}

    async listOrders(query: SyncQueryDto): Promise<SyncPageDto<SyncOrderDto>> {
        return this.toPage(await this.feed.findOrders(this.toCriteria(query)), query, toSyncOrder);
    }

    async listProducts(query: SyncQueryDto): Promise<SyncPageDto<SyncProductDto>> {
        const slice = await this.feed.findProducts(this.toCriteria(query));
        return this.toPage(slice, query, toSyncProduct);
    }

    async listInventory(query: SyncQueryDto): Promise<SyncPageDto<SyncInventoryDto>> {
        const slice = await this.feed.findInventory(this.toCriteria(query));
        return this.toPage(slice, query, toSyncInventory);
    }

    private toCriteria(query: SyncQueryDto): SyncCriteria {
        // Vừa theo cursor vừa tăng page là nhảy cóc mất dữ liệu mà không ai hay -> báo lỗi luôn
        if (query.cursor && query.page > 1) {
            throw new BadRequestException('Không dùng page cùng với cursor');
        }
        return {
            after: query.cursor ? decodeSyncCursor(query.cursor) : null,
            updatedSince: query.updatedSince ? new Date(query.updatedSince) : null,
            page: query.page,
            limit: query.limit,
        };
    }

    private toPage<Row, Item>(
        slice: SyncSlice<Row>,
        query: SyncQueryDto,
        map: (row: Row) => Item,
    ): SyncPageDto<Item> {
        const items = slice.rows.map(map);
        return {
            items,
            meta: new PaginatedResult(items, slice.total, query.page, query.limit).meta,
            // Không có gì mới thì trả lại cursor cũ: máy khách cứ lưu đè là đúng, khỏi rẽ nhánh
            nextCursor: slice.last ? encodeSyncCursor(slice.last) : (query.cursor ?? null),
            hasMore: slice.hasMore,
        };
    }
}
