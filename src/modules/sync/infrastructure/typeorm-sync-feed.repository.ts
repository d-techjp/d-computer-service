import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Order } from '../../orders/entities/order.entity';
import type { ProductStatus } from '../../products/entities/product.entity';
import type { BundleInventoryPolicy } from '../../products/entities/product-variant.entity';
import {
    ON_SHELF_RESERVED_STATUSES,
    type SyncCriteria,
    SyncFeedRepository,
    type SyncInventoryRow,
    type SyncProductRow,
    type SyncSlice,
} from '../domain/sync-feed.repository';
import { INVENTORY_FEED_SQL, ORDERS_FEED_SQL, pageSql, PRODUCTS_FEED_SQL } from './sync-feed.sql';

interface FeedRow {
    id: string;
    changed_at: Date;
    /** `changed_at` dạng chuỗi, đủ micro giây. */
    position: string;
}

interface VariantFeedRow extends FeedRow {
    product_id: string;
    sku: string;
    is_price_on_request: boolean;
    is_deleted: boolean;
}

interface ProductFeedRow extends VariantFeedRow {
    product_name: string;
    variant_name: string;
    price: string;
    product_status: ProductStatus;
    is_active: boolean;
}

interface InventoryFeedRow extends VariantFeedRow {
    stock: number;
    reserved: string;
    track_inventory: boolean;
    bundle_inventory_policy: BundleInventoryPolicy | null;
}

/** Dùng SQL thô vì mốc thay đổi là biểu thức GREATEST qua nhiều bảng. */
@Injectable()
export class TypeOrmSyncFeedRepository extends SyncFeedRepository {
    constructor(@InjectRepository(Order) private readonly orders: Repository<Order>) {
        super();
    }

    async findOrders(criteria: SyncCriteria): Promise<SyncSlice<Order>> {
        const slice = await this.readSlice<FeedRow>(ORDERS_FEED_SQL, [], criteria);
        if (slice.rows.length === 0) return { ...slice, rows: [] };

        const found = await this.orders.find({
            where: { id: In(slice.rows.map((row) => row.id)) },
            withDeleted: true,
        });
        const byId = new Map(found.map((order) => [order.id, order]));
        return {
            ...slice,
            rows: slice.rows
                .map((row) => byId.get(row.id))
                .filter((order): order is Order => order !== undefined),
        };
    }

    async findProducts(criteria: SyncCriteria): Promise<SyncSlice<SyncProductRow>> {
        const slice = await this.readSlice<ProductFeedRow>(PRODUCTS_FEED_SQL, [], criteria);
        return {
            ...slice,
            rows: slice.rows.map((row) => ({
                variantId: row.id,
                productId: row.product_id,
                sku: row.sku,
                productName: row.product_name,
                variantName: row.variant_name,
                price: Number(row.price),
                isPriceOnRequest: row.is_price_on_request,
                productStatus: row.product_status,
                isActive: row.is_active,
                isDeleted: row.is_deleted,
                changedAt: row.changed_at,
            })),
        };
    }

    async findInventory(criteria: SyncCriteria): Promise<SyncSlice<SyncInventoryRow>> {
        const slice = await this.readSlice<InventoryFeedRow>(
            INVENTORY_FEED_SQL,
            [ON_SHELF_RESERVED_STATUSES],
            criteria,
        );
        return {
            ...slice,
            rows: slice.rows.map((row) => ({
                variantId: row.id,
                productId: row.product_id,
                sku: row.sku,
                stock: row.stock,
                reserved: Number(row.reserved),
                trackInventory: row.track_inventory,
                bundleInventoryPolicy: row.bundle_inventory_policy,
                isPriceOnRequest: row.is_price_on_request,
                isDeleted: row.is_deleted,
                changedAt: row.changed_at,
            })),
        };
    }

    private async readSlice<T extends FeedRow>(
        feedSql: string,
        feedParams: unknown[],
        { after, updatedSince, page, limit }: SyncCriteria,
    ): Promise<SyncSlice<T>> {
        const params = [...feedParams];
        if (after) params.push(after.changedAt, after.id);
        else if (updatedSince) params.push(updatedSince);

        const sql = pageSql(feedSql, feedParams.length + 1, {
            after: after !== null,
            updatedSince: updatedSince !== null,
        });
        // Lấy dư 1 dòng để biết còn trang sau: `total` đếm ở truy vấn khác nên có thể lệch nhau
        const [found, counted] = await Promise.all([
            this.orders.query<T[]>(sql.rows, [...params, limit + 1, (page - 1) * limit]),
            this.orders.query<{ total: string }[]>(sql.count, params),
        ]);

        const rows = found.slice(0, limit);
        const last = rows.at(-1);
        return {
            rows,
            last: last ? { changedAt: last.position, id: last.id } : null,
            hasMore: found.length > limit,
            total: Number(counted[0].total),
        };
    }
}
