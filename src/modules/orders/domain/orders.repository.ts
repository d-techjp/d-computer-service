import type { RepositoryPage } from '../../../common/interfaces/repository-page.interface';
import type { RecordMovementInput } from '../../inventory/domain/inventory.repository';
import type { ProductBundleItem } from '../../products/entities/product-bundle-item.entity';
import type { ProductVariant } from '../../products/entities/product-variant.entity';
import type { QueryOrderDto } from '../dto/query-order.dto';
import type { OrderItem } from '../entities/order-item.entity';
import type { Order } from '../entities/order.entity';

/**
 * Đặt/huỷ đơn phải sửa Order + OrderItem + ProductVariant (+ số liệu tổng hợp
 * trên Product) trong CÙNG một transaction — vượt ra ngoài một aggregate/
 * repository đơn lẻ. `OrdersUnitOfWork` là cửa duy nhất OrdersService được phép
 * đọc/ghi trong transaction đó; mọi quy tắc nghiệp vụ (tính tiền, validate tồn
 * kho, bung combo, máy trạng thái, sinh mã đơn) vẫn nằm ở service — đây chỉ là
 * các thao tác đọc/ghi thuần, không quyết định business logic.
 */
export interface OrdersUnitOfWork {
    /**
     * SELECT ... FOR UPDATE theo thứ tự id cố định — khoá biến thể, tránh
     * deadlock. Nạp kèm `product` để service kiểm tra trạng thái bán.
     */
    lockVariants(variantIds: string[]): Promise<Map<string, ProductVariant>>;

    /** Thành phần của các combo, đọc trong transaction; kèm `componentVariant`. */
    findBundleItems(bundleVariantIds: string[]): Promise<ProductBundleItem[]>;

    saveVariant(variant: ProductVariant): Promise<ProductVariant>;

    /** Tính lại min/max giá, tồn kho, đã bán, trạng thái của các product liên quan. */
    refreshProductAggregates(productIds: string[]): Promise<void>;

    createOrderItem(data: Partial<OrderItem>): OrderItem;

    /**
     * Ghi các dòng component của combo. Phải là một lần lưu RIÊNG, sau khi dòng
     * cha đã có trong DB — `parent_item_id` là FK trỏ về chính bảng này, cascade
     * của TypeORM không đảm bảo cha được chèn trước con.
     */
    saveOrderItems(items: OrderItem[]): Promise<OrderItem[]>;

    createOrder(data: Partial<Order>): Order;

    saveOrder(order: Order): Promise<Order>;

    /**
     * SELECT ... FOR UPDATE dòng đơn rồi nạp kèm items. Mọi thao tác đổi trạng
     * thái đều đi qua đây: webhook Stripe xác nhận thanh toán và admin huỷ đơn có
     * thể đến cùng lúc — không khoá thì bên lưu sau ghi đè bên trước, kho đã trừ
     * mà đơn lại thành `cancelled`. Luôn khoá đơn TRƯỚC biến thể để không deadlock.
     */
    lockOrder(id: string): Promise<Order | null>;

    /** Kiểm tra trùng mã đơn, tính cả bản ghi đã soft-delete. */
    codeExists(code: string): Promise<boolean>;

    /**
     * Ghi một dòng sổ nhập-xuất kho — cùng transaction với việc trừ/hoàn kho ở
     * trên, để sổ kho không bao giờ lệch với `ProductVariant.stock`. Xem
     * `InventoryModule`/`recordInventoryMovement`.
     */
    recordInventoryMovement(data: RecordMovementInput): Promise<void>;
}

/** Số liệu đơn của một khách — xem `OrdersService.customerStats` về cách đếm. */
export interface CustomerOrderStats {
    orderCount: number;
    completedCount: number;
    cancelledCount: number;
    totalSpent: number;
    firstOrderAt: Date | null;
    lastOrderAt: Date | null;
}

export abstract class OrdersRepository {
    abstract search(criteria: QueryOrderDto): Promise<RepositoryPage<Order>>;

    abstract findById(id: string): Promise<Order | null>;

    abstract findByCode(code: string): Promise<Order | null>;

    abstract findByIdempotencyKey(idempotencyKey: string): Promise<Order | null>;

    /**
     * Lỗi do `idempotency_key` đã có đơn: hai lệnh cùng mã chạy song song, lệnh
     * sau thua ở bước ghi. Chỉ đúng với ràng buộc này, không tính trùng mã đơn.
     */
    abstract isIdempotencyConflict(error: unknown): boolean;

    abstract save(order: Order): Promise<Order>;

    /**
     * Ghi ĐÚNG các cột được đưa vào bằng một câu UPDATE. Dùng cho thao tác chỉ gắn
     * thêm thông tin thanh toán: đọc cả đơn lên rồi `save` lại sẽ ghi đè trạng thái
     * mà webhook Stripe vừa đổi trong lúc đó (đơn đã trả tiền quay về chờ thanh toán).
     */
    abstract patch(
        id: string,
        values: Partial<
            Pick<Order, 'paymentStatus' | 'stripeCheckoutSessionId' | 'stripePaymentIntentId'>
        >,
    ): Promise<void>;

    abstract customerStats(userId: string): Promise<CustomerOrderStats>;

    abstract runTransaction<T>(work: (unitOfWork: OrdersUnitOfWork) => Promise<T>): Promise<T>;
}
