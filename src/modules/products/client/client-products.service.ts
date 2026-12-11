import { Injectable } from '@nestjs/common';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import { CategoriesService } from '../../categories/application/categories.service';
import { CategoryRefinementsService } from '../../product-attributes/application/category-refinements.service';
import type { ProductDescriptionView } from '../application/products.service';
import { ProductsService } from '../application/products.service';
import type { QueryProductDto } from '../dto/query-product.dto';
import { Product } from '../entities/product.entity';
import { VISIBLE_STATUSES } from './client-visibility';
import type { ClientQueryProductDto } from './dto/client-query-product.dto';
import type { ProductFacetsDto } from './dto/product-facets.dto';
import {
    type FacetSelectionInput,
    type RefinedProducts,
    hasFacetSelection,
    refineProducts,
} from './product-facets';

/** Lớp mỏng bọc `ProductsService` cho storefront: mọi truy vấn đều bị rào theo `VISIBLE_STATUSES`. */
@Injectable()
export class ClientProductsService {
    constructor(
        private readonly productsService: ProductsService,
        private readonly categoriesService: CategoriesService,
        private readonly refinementsService: CategoryRefinementsService,
    ) {}

    /**
     * Storefront lọc theo slug (SEO-friendly URL); `ProductsService`/repository vẫn
     * chỉ biết lọc theo uuid, nên slug được resolve ở đây trước khi giao xuống dưới.
     * Slug danh mục lạ -> `NotFoundException` từ `findBySlug`, giống cách trang chi
     * tiết sản phẩm 404 khi slug không tồn tại, thay vì âm thầm trả danh sách rỗng.
     *
     * Có chọn hãng / thuộc tính / khoảng giá thì danh sách đi qua đúng phép lọc của
     * facet (`refine`) rồi mới phân trang — hai bên dùng chung một nguồn nên con số
     * trên bộ lọc luôn khớp số sản phẩm hiện ra.
     */
    async findAll(query: ClientQueryProductDto): Promise<PaginatedResult<Product>> {
        const selection = this.selectionOf(query);
        const criteria = await this.toCriteria(query);
        if (!hasFacetSelection(selection)) {
            return this.productsService.findAll(criteria, VISIBLE_STATUSES);
        }
        const { matchedIds } = await this.refine(criteria, selection);
        return this.productsService.findAll(criteria, VISIBLE_STATUSES, matchedIds);
    }

    /** Bộ lọc kèm số đếm cho đúng phạm vi mà `findAll` đang liệt kê */
    async findFacets(query: ClientQueryProductDto): Promise<ProductFacetsDto> {
        const selection = this.selectionOf(query);
        const criteria = await this.toCriteria(query);
        return (await this.refine(criteria, selection)).facets;
    }

    private selectionOf(query: ClientQueryProductDto): FacetSelectionInput {
        return {
            brandSlugs: query.brand ?? [],
            valueIds: query.values ?? [],
            priceRanges: query.priceRanges ?? [],
        };
    }

    private async toCriteria(query: ClientQueryProductDto): Promise<QueryProductDto> {
        const categoryId = query.category
            ? (await this.categoriesService.findBySlug(query.category)).id
            : undefined;
        // Object.assign, KHÔNG spread — spread làm mất getter `skip` trên prototype
        // của PaginationQueryDto (xem quy ước tách client/admin của các module khác).
        // Rào trạng thái đi qua tham số riêng nên client không nới rộng được. Hãng
        // KHÔNG thành `brandId`: nó là một nhóm facet, lọc ở `refine`.
        return Object.assign(query, { categoryId });
    }

    private async refine(
        criteria: QueryProductDto,
        selection: FacetSelectionInput,
    ): Promise<RefinedProducts> {
        const [candidates, refinements] = await Promise.all([
            this.productsService.findFacetCandidates(criteria, VISIBLE_STATUSES),
            criteria.categoryId ? this.refinementsService.effectiveFor(criteria.categoryId) : [],
        ]);
        const valuesByProduct = await this.refinementsService.productValueIds(refinements);
        return refineProducts(candidates, refinements, valuesByProduct, selection);
    }

    findOne(id: string): Promise<Product> {
        return this.productsService.findOne(id, VISIBLE_STATUSES);
    }

    findBySlug(slug: string): Promise<Product> {
        return this.productsService.findBySlug(slug, VISIBLE_STATUSES);
    }

    getDescription(id: string): Promise<ProductDescriptionView> {
        return this.productsService.getDescription(id, VISIBLE_STATUSES);
    }

    /** Xác nhận sản phẩm hiển thị được rồi mới cho đọc dữ liệu con (biến thể, option). */
    assertVisible(id: string): Promise<void> {
        return this.productsService.assertExists(id, VISIBLE_STATUSES);
    }
}
