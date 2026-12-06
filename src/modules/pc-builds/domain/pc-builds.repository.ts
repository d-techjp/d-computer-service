import type { RepositoryPage } from '../../../common/interfaces/repository-page.interface';
import type { Order } from '../../orders/entities/order.entity';
import type { ProductVariant } from '../../products/entities/product-variant.entity';
import type { QueryPcBuildDto } from '../dto/query-pc-build.dto';
import type { PcBuildItem } from '../entities/pc-build-item.entity';
import type { PcBuild } from '../entities/pc-build.entity';

export interface PcBuildListRow {
    build: PcBuild;
    itemCount: number;
}

/**
 * Port persistence của Build PC (abstract class = DI token, cùng convention các
 * module khác). Gồm cả phần ĐỌC biến thể linh kiện: module chỉ đọc bảng của
 * products qua `forFeature`, không import ProductsModule.
 */
export abstract class PcBuildsRepository {
    abstract create(data: Partial<PcBuild>): PcBuild;

    /**
     * Lưu cấu hình. `items` khác `undefined` thì THAY NGUYÊN danh sách linh kiện,
     * cùng một transaction với dòng cha để tổng tiền và các dòng không bao giờ lệch nhau.
     */
    abstract saveWithItems(build: PcBuild, items?: Partial<PcBuildItem>[]): Promise<PcBuild>;

    abstract search(criteria: QueryPcBuildDto): Promise<RepositoryPage<PcBuildListRow>>;

    /** Kèm items (sắp theo position) và tên người tạo/sửa */
    abstract findById(id: string): Promise<PcBuild | null>;

    abstract softRemove(build: PcBuild): Promise<void>;

    /** Đơn đã tạo từ các cấu hình (chỉ cột tóm tắt), mới nhất trước, gom theo cấu hình */
    abstract findOrdersByBuild(buildIds: string[]): Promise<Map<string, Order[]>>;

    /** Số thứ tự tiếp theo của mã 請求書 — lấy từ sequence nên không trùng khi tạo đồng thời */
    abstract nextCodeSequence(): Promise<number>;

    /**
     * Biến thể theo id, kèm product (chưa xoá) và danh mục + danh mục cha để suy
     * ra nhóm linh kiện. Biến thể đã xoá / thuộc sản phẩm đã xoá không có trong kết quả.
     */
    abstract findComponentVariants(ids: string[]): Promise<ProductVariant[]>;

    /** Như `findComponentVariants` nhưng theo mã quét: SKU khớp trước, rồi barcode JAN */
    abstract findComponentByCode(code: string): Promise<ProductVariant | null>;

    /** Map `sku_code` → id danh mục (chưa xoá) cho các mã yêu cầu */
    abstract findCategoryIdsByCodes(codes: string[]): Promise<Map<string, string>>;
}
