import type { RepositoryPage } from '../../../common/interfaces/repository-page.interface';
import type { ProductVariant } from '../../products/entities/product-variant.entity';
import type { RefinableItem } from '../../product-attributes/application/refinement-facets';

export interface CatalogCandidate extends RefinableItem {
    brandName: string | null;
}

export interface CatalogCriteria {
    /** Danh mục của nhóm — gồm cả danh mục con trực tiếp, giống `slotOfVariant` */
    categoryId: string;
    search?: string;
    inStock?: boolean;
}

export interface CatalogPageCriteria extends CatalogCriteria {
    productIds: string[];
    sortBy: string;
    sortOrder: 'ASC' | 'DESC';
    skip: number;
    take: number;
}

/**
 * Đọc catalogue cho màn chọn linh kiện. Tách khỏi `PcBuildsRepository` vì đây là
 * truy vấn tìm kiếm (ứng viên + trang biến thể), không phải lưu cấu hình.
 */
export abstract class PcBuildCatalogRepository {
    /** Sản phẩm thường, chưa lưu trữ, có ít nhất một biến thể khớp; kèm hãng + value id */
    abstract findCandidates(criteria: CatalogCriteria): Promise<CatalogCandidate[]>;

    /** Một trang biến thể của các sản phẩm đã lọc, kèm product + brand */
    abstract findVariantPage(
        criteria: CatalogPageCriteria,
    ): Promise<RepositoryPage<ProductVariant>>;
}
