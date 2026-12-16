import type { Order, ShippingAddress } from '../../orders/entities/order.entity';
import { WALK_IN_CUSTOMER_NAME } from '../../orders/enums/order.enum';
import { ProductStatus } from '../../products/entities/product.entity';
import { BundleInventoryPolicy } from '../../products/entities/product-variant.entity';
import { SyncProductStatus, SyncStockMode } from '../dto/sync-catalog.dto';
import type { SyncInventoryRow, SyncProductRow } from './sync-feed.repository';
import { toSyncCustomer, toSyncInventory, toSyncOrder, toSyncProduct } from './sync.mapper';

const address = (data: Partial<ShippingAddress> = {}): ShippingAddress => ({
    fullName: '',
    phone: '',
    street: '',
    province: '',
    ...data,
});

const productRow = (data: Partial<SyncProductRow> = {}): SyncProductRow => ({
    variantId: 'v1',
    productId: 'p1',
    sku: 'SSD-1',
    productName: 'SSD',
    variantName: '1TB',
    price: 15000,
    isPriceOnRequest: false,
    productStatus: ProductStatus.ACTIVE,
    isActive: true,
    isDeleted: false,
    changedAt: new Date(0),
    ...data,
});

const inventoryRow = (data: Partial<SyncInventoryRow> = {}): SyncInventoryRow => ({
    variantId: 'v1',
    productId: 'p1',
    sku: 'SSD-1',
    stock: 10,
    reserved: 2,
    trackInventory: true,
    bundleInventoryPolicy: null,
    isPriceOnRequest: false,
    isDeleted: false,
    changedAt: new Date(0),
    ...data,
});

describe('toSyncCustomer', () => {
    it('trả null khi đơn tại quầy không ghi thông tin khách', () => {
        expect(toSyncCustomer(address({ fullName: WALK_IN_CUSTOMER_NAME }))).toBeNull();
    });

    it('giữ SĐT dù không có tên', () => {
        const customer = toSyncCustomer(
            address({ fullName: WALK_IN_CUSTOMER_NAME, phone: '09000000000' }),
        );
        expect(customer).toEqual({ name: null, phone: '09000000000', address: null });
    });

    it('phần địa chỉ thiếu là null, không phải chuỗi rỗng', () => {
        const customer = toSyncCustomer(address({ fullName: '山田', province: '大阪府' }));
        expect(customer?.address).toEqual({
            street: null,
            ward: null,
            district: null,
            province: '大阪府',
        });
    });
});

describe('toSyncOrder', () => {
    it('thuế chưa chốt nên báo 0, total giữ nguyên giá đã gồm thuế', () => {
        const order = {
            shippingAddress: address(),
            items: [],
            total: 30800,
            deletedAt: null,
        } as unknown as Order;
        expect(toSyncOrder(order)).toMatchObject({ total: 30800, taxIncluded: 0 });
    });

    it('không để lọt email, mã Stripe, ghi chú', () => {
        const order = {
            shippingAddress: address({ note: 'GHI-CHU' }),
            items: [],
            total: 1000,
            deletedAt: null,
            customerEmail: 'a@example.com',
            stripePaymentIntentId: 'pi_1',
            note: 'GHI-CHU',
        } as unknown as Order;
        expect(JSON.stringify(toSyncOrder(order))).not.toMatch(/example\.com|pi_1|GHI-CHU/);
    });
});

describe('toSyncProduct', () => {
    it.each([
        ['đang bán', {}, SyncProductStatus.ACTIVE],
        [
            'hết hàng vẫn là đang bán',
            { productStatus: ProductStatus.OUT_OF_STOCK },
            SyncProductStatus.ACTIVE,
        ],
        ['nháp', { productStatus: ProductStatus.DRAFT }, SyncProductStatus.INACTIVE],
        ['biến thể tắt', { isActive: false }, SyncProductStatus.INACTIVE],
        ['đã xoá', { isDeleted: true }, SyncProductStatus.INACTIVE],
    ])('%s', (_label, data, status) => {
        expect(toSyncProduct(productRow(data)).status).toBe(status);
    });
});

describe('toSyncInventory', () => {
    it('tồn thực = còn bán được + đang giữ', () => {
        expect(toSyncInventory(inventoryRow())).toMatchObject({
            stockMode: SyncStockMode.TRACKED,
            onHand: 12,
            reserved: 2,
            available: 10,
            incomingFromSupplier: null,
            incomingNote: 'Chưa có dữ liệu',
        });
    });

    it.each([
        ['hàng không đếm tồn', { trackInventory: false }, SyncStockMode.UNTRACKED],
        [
            'combo lấy hàng từ linh kiện',
            { bundleInventoryPolicy: BundleInventoryPolicy.DERIVED_FROM_COMPONENTS },
            SyncStockMode.BUNDLE,
        ],
    ])('%s không báo số tồn', (_label, data, stockMode) => {
        expect(toSyncInventory(inventoryRow(data))).toMatchObject({
            stockMode,
            onHand: null,
            reserved: null,
            available: null,
        });
    });
});
