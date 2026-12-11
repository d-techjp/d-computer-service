import {
    PRICE_BUCKETS,
    type PriceRange,
    parsePriceRange,
    priceRangeKey,
} from '../../product-attributes/application/price-ranges';
import {
    computeRefinements,
    type RefinableItem,
} from '../../product-attributes/application/refinement-facets';
import type { EffectiveRefinementDto } from '../../product-attributes/dto/refinement-response.dto';
import type { ProductFacetCandidate } from '../domain/products.repository';
import type { ProductFacetOptionDto, ProductFacetsDto } from './dto/product-facets.dto';

/** Lựa chọn storefront gửi lên, đúng như trên URL */
export interface FacetSelectionInput {
    brandSlugs: string[];
    valueIds: string[];
    priceRanges: string[];
}

export interface RefinedProducts {
    /** Sản phẩm khớp mọi bộ lọc — danh sách chỉ lấy trong các id này */
    matchedIds: string[];
    facets: ProductFacetsDto;
}

export function hasFacetSelection(selection: FacetSelectionInput): boolean {
    return (
        selection.brandSlugs.length > 0 ||
        selection.valueIds.length > 0 ||
        selection.priceRanges.length > 0
    );
}

/** Hiện lựa chọn còn ra hàng, hoặc đang tích (để còn bỏ tích được dù đếm ra 0) */
const visible = (option: { count: number; selected: boolean }): boolean =>
    option.count > 0 || option.selected;

/**
 * Slug hãng -> id. Slug lạ (URL cũ, hãng đã xoá) giữ nguyên làm "id" không khớp
 * ai: kết quả ra rỗng thay vì âm thầm bỏ bộ lọc và trả cả danh sách.
 */
function resolveBrandIds(candidates: readonly ProductFacetCandidate[], slugs: string[]): string[] {
    const idBySlug = new Map<string, string>();
    for (const candidate of candidates) {
        if (candidate.brandId && candidate.brandSlug) {
            idBySlug.set(candidate.brandSlug, candidate.brandId);
        }
    }
    return slugs.map((slug) => idBySlug.get(slug) ?? `unknown:${slug}`);
}

function buildBrandFacet(
    candidates: readonly ProductFacetCandidate[],
    counts: ReadonlyMap<string, number>,
    selectedSlugs: ReadonlySet<string>,
): ProductFacetsDto['brands'] {
    const brands = new Map<string, { label: string; slug: string }>();
    for (const { brandId, brandName, brandSlug } of candidates) {
        if (brandId && brandSlug)
            brands.set(brandId, { label: brandName ?? brandSlug, slug: brandSlug });
    }
    return [...brands]
        .map(([id, brand]) => ({
            id,
            ...brand,
            count: counts.get(id) ?? 0,
            selected: selectedSlugs.has(brand.slug),
        }))
        .filter(visible)
        .sort((a, b) => a.label.localeCompare(b.label));
}

function buildAttributeFacets(
    refinements: readonly EffectiveRefinementDto[],
    counts: ReadonlyMap<string, number>,
    selectedValues: ReadonlySet<string>,
): ProductFacetsDto['attributes'] {
    return refinements
        .map(({ attribute }) => ({
            id: attribute.id,
            code: attribute.code,
            name: attribute.name,
            values: attribute.values
                .map((value): ProductFacetOptionDto => ({
                    id: value.id,
                    label: value.value,
                    count: counts.get(value.id) ?? 0,
                    selected: selectedValues.has(value.id),
                }))
                .filter(visible),
        }))
        .filter((facet) => facet.values.length > 0);
}

/**
 * Lọc + đếm facet storefront trong bộ nhớ — thuần, không đụng DB. Catalogue cỡ vài
 * nghìn sản phẩm nên chưa cần search index; đổi sang SQL/ES thì chỉ thay hàm này.
 */
export function refineProducts(
    candidates: readonly ProductFacetCandidate[],
    refinements: readonly EffectiveRefinementDto[],
    valuesByProduct: ReadonlyMap<string, string[]>,
    selection: FacetSelectionInput,
): RefinedProducts {
    const valueAttribute = new Map(
        refinements.flatMap(({ attribute }) =>
            attribute.values.map((value) => [value.id, attribute.id] as const),
        ),
    );
    const selectedRanges = selection.priceRanges
        .map(parsePriceRange)
        .filter((range): range is PriceRange => range !== null);
    const items: RefinableItem[] = candidates.map((candidate) => ({
        id: candidate.id,
        brandId: candidate.brandId,
        valueIds: valuesByProduct.get(candidate.id) ?? [],
        price: candidate.price,
    }));

    const counts = computeRefinements(
        items,
        {
            brandIds: resolveBrandIds(candidates, selection.brandSlugs),
            valueIds: selection.valueIds,
            priceRanges: selectedRanges,
        },
        valueAttribute,
        PRICE_BUCKETS,
    );

    const selectedRangeKeys = new Set(selectedRanges.map(priceRangeKey));
    const priceRanges = PRICE_BUCKETS.map((bucket, index) => ({
        key: priceRangeKey(bucket),
        min: bucket.min,
        max: bucket.max,
        count: counts.priceCounts[index],
        selected: selectedRangeKeys.has(priceRangeKey(bucket)),
    })).filter(visible);

    return {
        matchedIds: counts.matchedIds,
        facets: {
            total: counts.matchedIds.length,
            brands: buildBrandFacet(candidates, counts.brandCounts, new Set(selection.brandSlugs)),
            attributes: buildAttributeFacets(
                refinements,
                counts.valueCounts,
                new Set(selection.valueIds),
            ),
            priceRanges,
        },
    };
}
