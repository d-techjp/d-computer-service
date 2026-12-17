import type { Order, ShippingAddress } from '../../orders/entities/order.entity';
import { WALK_IN_CUSTOMER_NAME } from '../../orders/enums/order.enum';
import { ProductStatus } from '../../products/entities/product.entity';
import { BundleInventoryPolicy } from '../../products/entities/product-variant.entity';
import {
    type SyncInventoryDto,
    type SyncProductDto,
    SyncProductStatus,
    SyncStockMode,
} from '../dto/sync-catalog.dto';
import type { SyncCustomerDto, SyncOrderDto } from '../dto/sync-order.dto';
import type { SyncInventoryRow, SyncProductRow } from './sync-feed.repository';

/** Hệ thống chỉ có một cửa hàng kiêm kho; có field sẵn để sau này thêm kho không vỡ API. */
const MAIN_LOCATION = 'main';
const NO_SUPPLIER_DATA_NOTE = 'Chưa có dữ liệu';

/** Giá đã gồm thuế nhưng shop chưa chốt số thuế, nên báo 0 thay vì tự tính một con số. */
const UNDETERMINED_TAX = 0;

/** `out_of_stock` do hệ thống tự lật theo tồn kho — hàng vẫn đang được bày bán. */
const ON_SALE_STATUSES: readonly ProductStatus[] = [
    ProductStatus.ACTIVE,
    ProductStatus.OUT_OF_STOCK,
];

const orNull = (value: string | null | undefined): string | null => value?.trim() || null;

/** Đơn tại quầy lưu chuỗi rỗng và tên mặc định — với sổ bán hàng đó là "không có". */
export const toSyncCustomer = (address: ShippingAddress): SyncCustomerDto | null => {
    const fullName = orNull(address.fullName);
    const name = fullName === WALK_IN_CUSTOMER_NAME ? null : fullName;
    const phone = orNull(address.phone);
    const parts = {
        street: orNull(address.street),
        ward: orNull(address.ward),
        district: orNull(address.district),
        province: orNull(address.province),
    };
    const hasAddress = Object.values(parts).some((part) => part !== null);

    if (!name && !phone && !hasAddress) return null;
    return { name, phone, address: hasAddress ? parts : null };
};

/** Liệt kê từng trường: thêm cột vào `orders` sau này không tự lọt ra ngoài. */
export const toSyncOrder = (order: Order): SyncOrderDto => ({
    id: order.id,
    code: order.code,
    channel: order.channel,
    source: order.source,
    status: order.status,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    paidAt: order.paidAt,
    completedAt: order.completedAt,
    cancelledAt: order.cancelledAt,
    isDeleted: order.deletedAt !== null,
    customer: toSyncCustomer(order.shippingAddress),
    items: order.items.map((item) => ({
        id: item.id,
        parentItemId: item.parentItemId,
        productId: item.productId,
        variantId: item.variantId,
        sku: item.sku,
        productName: item.productName,
        variantName: item.variantName,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        lineTotal: item.total,
    })),
    currency: 'JPY',
    subtotal: order.subtotal,
    discount: order.discount,
    shippingFee: order.shippingFee,
    assemblyFee: order.assemblyFee,
    total: order.total,
    taxIncluded: UNDETERMINED_TAX,
});

export const toSyncProduct = (row: SyncProductRow): SyncProductDto => ({
    variantId: row.variantId,
    productId: row.productId,
    sku: row.sku,
    productName: row.productName,
    variantName: row.variantName,
    price: row.price,
    isPriceOnRequest: row.isPriceOnRequest,
    status:
        !row.isDeleted && row.isActive && ON_SALE_STATUSES.includes(row.productStatus)
            ? SyncProductStatus.ACTIVE
            : SyncProductStatus.INACTIVE,
    isDeleted: row.isDeleted,
    updatedAt: row.changedAt,
});

export const resolveStockMode = (
    row: Pick<SyncInventoryRow, 'bundleInventoryPolicy' | 'trackInventory'>,
): SyncStockMode => {
    if (row.bundleInventoryPolicy === BundleInventoryPolicy.DERIVED_FROM_COMPONENTS) {
        return SyncStockMode.BUNDLE;
    }
    return row.trackInventory ? SyncStockMode.TRACKED : SyncStockMode.UNTRACKED;
};

export const toSyncInventory = (row: SyncInventoryRow): SyncInventoryDto => {
    const stockMode = resolveStockMode(row);
    const isTracked = stockMode === SyncStockMode.TRACKED;
    return {
        variantId: row.variantId,
        productId: row.productId,
        sku: row.sku,
        location: MAIN_LOCATION,
        stockMode,
        // `stock` đã trừ ngay lúc đặt đơn nên chính là số còn bán được
        onHand: isTracked ? row.stock + row.reserved : null,
        reserved: isTracked ? row.reserved : null,
        available: isTracked ? row.stock : null,
        incomingFromSupplier: null,
        incomingNote: NO_SUPPLIER_DATA_NOTE,
        isPriceOnRequest: row.isPriceOnRequest,
        isDeleted: row.isDeleted,
        updatedAt: row.changedAt,
    };
};
