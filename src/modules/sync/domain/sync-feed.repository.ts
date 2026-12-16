import type { Order } from '../../orders/entities/order.entity';
import { OrderStatus } from '../../orders/enums/order.enum';
import type { ProductStatus } from '../../products/entities/product.entity';
import type { BundleInventoryPolicy } from '../../products/entities/product-variant.entity';
import type { SyncPosition } from './sync-cursor';

/**
 * Đơn đã trừ `stock` nhưng hàng còn nằm ở shop = "số đang giữ". `shipping` đã rời
 * shop nên không tính; `awaiting_payment` chưa trừ kho nên cũng không tính.
 */
export const ON_SHELF_RESERVED_STATUSES: readonly OrderStatus[] = [
    OrderStatus.PENDING,
    OrderStatus.CONFIRMED,
    OrderStatus.PROCESSING,
];

export interface SyncCriteria {
    /** Đọc tiếp sau vị trí này; có thì bỏ qua `updatedSince`. */
    after: SyncPosition | null;
    updatedSince: Date | null;
    page: number;
    limit: number;
}

export interface SyncSlice<T> {
    rows: T[];
    /** Vị trí của dòng cuối trong lát này, null khi không có dòng nào. */
    last: SyncPosition | null;
    hasMore: boolean;
    /** Số bản ghi khớp điều kiện lọc, gồm cả lát này. */
    total: number;
}

export interface SyncProductRow {
    variantId: string;
    productId: string;
    sku: string;
    productName: string;
    variantName: string;
    price: number;
    isPriceOnRequest: boolean;
    productStatus: ProductStatus;
    isActive: boolean;
    isDeleted: boolean;
    changedAt: Date;
}

export interface SyncInventoryRow {
    variantId: string;
    productId: string;
    sku: string;
    stock: number;
    reserved: number;
    trackInventory: boolean;
    bundleInventoryPolicy: BundleInventoryPolicy | null;
    isPriceOnRequest: boolean;
    isDeleted: boolean;
    changedAt: Date;
}

/** Đọc dữ liệu theo thứ tự thay đổi `(mốc cập nhật, id)` — chỉ đọc, không bao giờ ghi. */
export abstract class SyncFeedRepository {
    abstract findOrders(criteria: SyncCriteria): Promise<SyncSlice<Order>>;

    abstract findProducts(criteria: SyncCriteria): Promise<SyncSlice<SyncProductRow>>;

    abstract findInventory(criteria: SyncCriteria): Promise<SyncSlice<SyncInventoryRow>>;
}
