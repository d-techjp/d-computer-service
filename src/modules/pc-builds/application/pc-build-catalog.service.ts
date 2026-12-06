import { Injectable } from '@nestjs/common';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import { resolveSortColumn } from '../../../common/utils/query.util';
import type { ProductVariant } from '../../products/entities/product-variant.entity';
import { ProductStatus } from '../../products/entities/product.entity';
import { CategoryRefinementsService } from '../../product-attributes/application/category-refinements.service';
import {
    computeRefinements,
    type RefinementResult,
} from '../../product-attributes/application/refinement-facets';
import type { EffectiveRefinementDto } from '../../product-attributes/dto/refinement-response.dto';
import {
    type CatalogCandidate,
    PcBuildCatalogRepository,
} from '../domain/pc-build-catalog.repository';
import { PcBuildsRepository } from '../domain/pc-builds.repository';
import type {
    FacetOptionDto,
    PcBuildComponentFacetsDto,
    PcBuildComponentRowDto,
    PcBuildComponentSearchDto,
} from '../dto/pc-build-component-search.dto';
import {
    COMPONENT_SORT_COLUMNS,
    type SearchPcBuildComponentsDto,
} from '../dto/search-pc-build-components.dto';
import { PC_BUILD_SLOTS } from '../enums/pc-build-slot.enum';

/** Hiện lựa chọn còn ra hàng, hoặc đang tích (để còn bỏ tích được dù đếm ra 0) */
function facetOption(id: string, label: string, count: number, selected: Set<string>) {
    return count > 0 || selected.has(id) ? { id, label, count, selected: selected.has(id) } : null;
}

/** Dựng bộ lọc hiển thị từ kết quả đếm — thuần, không đụng DB */
export function buildFacets(
    candidates: readonly CatalogCandidate[],
    refinements: readonly EffectiveRefinementDto[],
    counts: RefinementResult,
    selection: { brandIds: string[]; valueIds: string[] },
): PcBuildComponentFacetsDto {
    const selectedBrands = new Set(selection.brandIds);
    const selectedValues = new Set(selection.valueIds);

    const brandNames = new Map<string, string>();
    for (const candidate of candidates) {
        if (candidate.brandId) brandNames.set(candidate.brandId, candidate.brandName ?? '');
    }
    const brands = [...brandNames]
        .map(([id, name]) => facetOption(id, name, counts.brandCounts.get(id) ?? 0, selectedBrands))
        .filter((option): option is FacetOptionDto => option !== null)
        .sort((a, b) => a.label.localeCompare(b.label));

    const attributes = refinements
        .map(({ attribute }) => ({
            id: attribute.id,
            code: attribute.code,
            name: attribute.name,
            values: attribute.values
                .map((value) =>
                    facetOption(
                        value.id,
                        value.value,
                        counts.valueCounts.get(value.id) ?? 0,
                        selectedValues,
                    ),
                )
                .filter((option): option is FacetOptionDto => option !== null),
        }))
        .filter((facet) => facet.values.length > 0);

    return { brands, attributes };
}

/**
 * Màn chọn linh kiện kiểu "refinement search": ứng viên của nhóm → đếm/lọc theo
 * hãng + thuộc tính trong bộ nhớ (vài trăm sản phẩm mỗi nhóm, không cần search
 * index) → trang biến thể của các sản phẩm khớp.
 */
@Injectable()
export class PcBuildCatalogService {
    constructor(
        private readonly catalog: PcBuildCatalogRepository,
        private readonly pcBuilds: PcBuildsRepository,
        private readonly refinements: CategoryRefinementsService,
    ) {}

    async search(query: SearchPcBuildComponentsDto): Promise<PcBuildComponentSearchDto> {
        const selection = { brandIds: query.brandIds ?? [], valueIds: query.valueIds ?? [] };
        const definition = PC_BUILD_SLOTS.find((slot) => slot.slot === query.slot);
        const categoryId = definition
            ? (await this.pcBuilds.findCategoryIdsByCodes([definition.categoryCode])).get(
                  definition.categoryCode,
              )
            : undefined;
        if (!categoryId) {
            // Chưa có danh mục mang mã của nhóm: rỗng, không lỗi (màn hình báo "chưa gắn danh mục")
            const empty = new PaginatedResult<PcBuildComponentRowDto>(
                [],
                0,
                query.page,
                query.limit,
            );
            return { ...empty, facets: { brands: [], attributes: [] } };
        }

        const criteria = { categoryId, search: query.search, inStock: query.inStock };
        const [refinements, candidates] = await Promise.all([
            this.refinements.effectiveFor(categoryId),
            this.catalog.findCandidates(criteria),
        ]);
        const valueAttribute = new Map(
            refinements.flatMap(({ attribute }) =>
                attribute.values.map((value) => [value.id, attribute.id] as const),
            ),
        );
        const counts = computeRefinements(candidates, selection, valueAttribute);

        const page = await this.catalog.findVariantPage({
            ...criteria,
            productIds: counts.matchedIds,
            sortBy: resolveSortColumn(query.sortBy, COMPONENT_SORT_COLUMNS, 'createdAt'),
            sortOrder: query.sortOrder,
            skip: query.skip,
            take: query.limit,
        });
        const result = new PaginatedResult(
            page.items.map((variant) => this.toRow(variant)),
            page.total,
            query.page,
            query.limit,
        );
        return { ...result, facets: buildFacets(candidates, refinements, counts, selection) };
    }

    private toRow(variant: ProductVariant): PcBuildComponentRowDto {
        const { product } = variant;
        return {
            variantId: variant.id,
            productId: product.id,
            productName: product.name,
            variantName: variant.name === product.name ? '' : variant.name,
            sku: variant.sku,
            thumbnail: variant.thumbnail ?? product.thumbnail ?? null,
            brandName: product.brand?.name ?? null,
            price: Math.round(variant.price),
            stock: variant.stock,
            trackInventory: variant.trackInventory,
            warrantyMonths: product.warrantyMonths,
            sellable: variant.isActive && product.status === ProductStatus.ACTIVE,
        };
    }
}
