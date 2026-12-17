import type { ProductVariant } from '../../products/entities/product-variant.entity';
import type { Product } from '../../products/entities/product.entity';
import type { SyncWrite } from '../entities/sync-write.entity';
import type { StockChange } from './sync-movement';

export type SyncWriteRequest = Pick<SyncWrite, 'apiKeyId' | 'idempotencyKey' | 'requestHash'>;

export interface NewSyncProduct {
    product: Pick<
        Product,
        | 'name'
        | 'slug'
        | 'condition'
        | 'shortDescription'
        | 'thumbnail'
        | 'images'
        | 'specifications'
        | 'categoryId'
        | 'brandId'
    >;
    variant: Pick<ProductVariant, 'sku' | 'barcode' | 'price' | 'stock'>;
    descriptionHtml: string | null;
    attributeValueIds: string[];
}

/** Biến thể (chưa xoá) đang giữ SKU hoặc barcode, kể cả khi sản phẩm cha đã xoá. */
export interface CodeOwner {
    sku: string;
    barcode: string | null;
    isProductDeleted: boolean;
}

export interface SyncWriteUnitOfWork {
    /** SELECT ... FOR UPDATE; ném NotFoundException nếu không có hoặc sản phẩm đã xoá. */
    lockVariant(variantId: string): Promise<ProductVariant>;

    countReserved(variantId: string): Promise<number>;

    /** Đổi tồn, ghi sổ kho và tính lại số tổng của sản phẩm. */
    changeStock(variant: ProductVariant, change: StockChange, note: string | null): Promise<void>;

    /** Tạo sản phẩm NHÁP một biến thể, kèm mô tả, bộ lọc và dòng sổ nhập ban đầu. */
    insertDraftProduct(data: NewSyncProduct): Promise<{ productId: string; variantId: string }>;
}

export abstract class SyncWriteRepository {
    abstract findWrite(apiKeyId: string, idempotencyKey: string): Promise<SyncWrite | null>;

    /**
     * Chạy `work` và lưu kết quả trong CÙNG một transaction. Lệnh trùng mã gửi song
     * song sẽ đợi lệnh trước xong rồi nhận lại dòng đã lưu, `work` không chạy lần hai.
     */
    abstract runOnce(
        request: SyncWriteRequest,
        work: (uow: SyncWriteUnitOfWork) => Promise<object>,
    ): Promise<SyncWrite>;

    abstract findCodeOwners(sku?: string, barcode?: string): Promise<CodeOwner[]>;

    abstract countReserved(variantId: string): Promise<number>;

    /** Lỗi do hai bên cùng lấy một SKU / slug — dựng lại dữ liệu rồi chạy lại là được. */
    abstract isUniqueViolation(error: unknown): boolean;
}
