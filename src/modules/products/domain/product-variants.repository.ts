import type { ProductVariant } from '../entities/product-variant.entity';

export abstract class ProductVariantsRepository {
    abstract create(data: Partial<ProductVariant>): ProductVariant;

    abstract save(variant: ProductVariant): Promise<ProductVariant>;

    abstract saveMany(variants: ProductVariant[]): Promise<ProductVariant[]>;

    /**
     * Lưu phần thông tin admin sửa (giá, tên, ảnh, vị trí…) mà KHÔNG ghi `soldCount`,
     * và chỉ ghi `stock` cho biến thể có id trong `stockSetIds` (admin chủ động đặt lại).
     *
     * Biến thể được đọc lên từ trước; trong lúc đó một đơn hàng có thể đã trừ kho.
     * Lưu cả bản ghi sẽ ghi số tồn cũ đè lên, dù admin chỉ sửa giá.
     */
    abstract saveDetails(
        variants: ProductVariant[],
        stockSetIds: ReadonlySet<string>,
    ): Promise<ProductVariant[]>;

    /** Kèm `product` để service kiểm tra productType mà không cần query thêm. */
    abstract findById(id: string): Promise<ProductVariant | null>;

    abstract findByIds(ids: string[]): Promise<ProductVariant[]>;

    /**
     * Giá vốn của từng biến thể, trả riêng thành map `variantId -> costPrice`.
     *
     * `ProductVariant.costPrice` khai `select: false` nên KHÔNG bao giờ đi kèm
     * trong các truy vấn thường — đó là hàng rào giữ giá vốn khỏi lọt ra API
     * storefront. Muốn đọc thì phải hỏi thẳng qua đây, và chỉ tầng quản trị mới
     * được gọi. Đừng gỡ `select: false` để tiện hơn: làm vậy là mọi endpoint
     * public tự động lộ giá vốn.
     */
    abstract findCostPrices(variantIds: string[]): Promise<Map<string, number | null>>;

    abstract findByProductId(productId: string): Promise<ProductVariant[]>;

    abstract findDefaultByProductId(productId: string): Promise<ProductVariant | null>;

    abstract countByProductId(productId: string): Promise<number>;

    abstract countByProductIds(productIds: string[]): Promise<Map<string, number>>;

    abstract countBySku(sku: string, excludeId?: string): Promise<number>;

    /**
     * Mọi SKU bắt đầu bằng `prefix`, KỂ CẢ biến thể đã xoá mềm — số thứ tự đã cấp
     * thì không cấp lại, kẻo tem/đơn cũ trỏ nhầm sang hàng mới.
     */
    abstract findSkusByPrefix(prefix: string): Promise<string[]>;

    /** Khớp chính xác theo SKU (kèm `product`); bỏ qua biến thể hoặc sản phẩm cha đã xoá mềm. */
    abstract findBySku(sku: string): Promise<ProductVariant | null>;

    /** Khớp chính xác theo mã vạch EAN/JAN (kèm `product`); bỏ qua biến thể hoặc sản phẩm cha đã xoá mềm. */
    abstract findByBarcode(barcode: string): Promise<ProductVariant | null>;

    /**
     * Biến thể đang giữ mã vạch, KỂ CẢ khi sản phẩm cha đã xoá mềm (`product` = null) —
     * unique index vẫn tính dòng đó nên `findByBarcode` không đủ để kiểm trùng.
     */
    abstract findBarcodeOwner(barcode: string, excludeId?: string): Promise<ProductVariant | null>;

    abstract softRemove(variant: ProductVariant): Promise<void>;

    /**
     * Bỏ cờ mặc định ở mọi biến thể khác — giữ đúng 1 biến thể mặc định / sản phẩm.
     * Bỏ trống `exceptVariantId` để xoá cờ ở TẤT CẢ biến thể (dùng khi biến thể
     * mới còn chưa có id, ví dụ lúc tạo).
     *
     * Phải gọi TRƯỚC khi lưu biến thể sẽ mang cờ `true` — partial unique index
     * `is_default` không deferrable, nên nếu lưu trước rồi mới clear, câu lưu đó
     * tự vi phạm ràng buộc ngay khi có 2 dòng cùng `true`, dù chỉ thoáng qua.
     */
    abstract clearDefaultFlag(productId: string, exceptVariantId?: string): Promise<void>;

    /**
     * Biến thể dưới ngưỡng cảnh báo. Bỏ qua biến thể không theo dõi kho và
     * biến thể của sản phẩm đã archive.
     */
    abstract findLowStock(limit: number): Promise<ProductVariant[]>;
}
