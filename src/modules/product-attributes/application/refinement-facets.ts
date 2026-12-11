import { inPriceRange, type PriceRange } from './price-ranges';

/**
 * Lõi "refinement search" (theo cách SFCC làm), viết thuần để test được và để
 * storefront dùng lại sau này:
 *   - Trong CÙNG một nhóm là HOẶC (tích AMD + Intel → ra cả hai).
 *   - Giữa các nhóm là VÀ (Intel + LGA 1700).
 *   - Số đếm của một nhóm tính theo mọi bộ lọc TRỪ chính nhóm đó, nên tích "AMD"
 *     thì "Intel" vẫn hiện số thật thay vì về 0 — người dùng biết tích thêm sẽ ra gì.
 * Đếm theo SẢN PHẨM (không theo biến thể), giống con số trên các trang mẫu.
 * Khoảng giá là một nhóm như mọi nhóm khác (storefront dùng; Build PC không truyền).
 */

/** Một sản phẩm ứng viên: hãng + toàn bộ value id thuộc tính nó mang */
export interface RefinableItem {
    id: string;
    brandId: string | null;
    valueIds: string[];
    /** Giá để xếp vào khoảng giá; null/bỏ trống = không có giá để so (取り寄せ品 chưa nhập giá) */
    price?: number | null;
}

export interface RefinementSelection {
    brandIds: string[];
    /** Các value id đã tích, chưa gom nhóm — gom theo `valueAttribute` bên dưới */
    valueIds: string[];
    priceRanges?: PriceRange[];
}

export interface RefinementResult {
    /** Sản phẩm khớp mọi bộ lọc, giữ thứ tự đầu vào */
    matchedIds: string[];
    brandCounts: Map<string, number>;
    valueCounts: Map<string, number>;
    /** Số sản phẩm của từng khoảng trong `priceBuckets`, cùng thứ tự */
    priceCounts: number[];
}

/** Nhóm bộ lọc: hãng, hoặc một thuộc tính (theo attribute id) */
type GroupKey = string;
const BRAND_GROUP: GroupKey = '__brand__';
const PRICE_GROUP: GroupKey = '__price__';
type Matcher = (item: RefinableItem) => boolean;

/**
 * Gom lựa chọn thành nhóm. Value id không có trong `valueAttribute` (vừa bị xoá
 * trong lúc màn hình đang mở, hoặc không thuộc bộ lọc của danh mục) bị bỏ qua
 * thay vì lọc ra rỗng.
 */
function groupSelection(
    selection: RefinementSelection,
    valueAttribute: ReadonlyMap<string, string>,
): Map<GroupKey, Matcher> {
    const groups = new Map<GroupKey, Matcher>();
    if (selection.brandIds.length > 0) {
        const brands = new Set(selection.brandIds);
        groups.set(BRAND_GROUP, (item) => item.brandId !== null && brands.has(item.brandId));
    }
    const ranges = selection.priceRanges ?? [];
    if (ranges.length > 0) {
        groups.set(PRICE_GROUP, (item) => ranges.some((range) => inPriceRange(item.price, range)));
    }

    const valuesByAttribute = new Map<string, Set<string>>();
    for (const valueId of selection.valueIds) {
        const attributeId = valueAttribute.get(valueId);
        if (!attributeId) continue;
        const allowed = valuesByAttribute.get(attributeId) ?? new Set<string>();
        allowed.add(valueId);
        valuesByAttribute.set(attributeId, allowed);
    }
    for (const [attributeId, allowed] of valuesByAttribute) {
        groups.set(attributeId, (item) => item.valueIds.some((valueId) => allowed.has(valueId)));
    }
    return groups;
}

/** Khớp mọi nhóm, trừ nhóm `skip` (dùng khi đếm cho chính nhóm đó) */
function matchesAll(item: RefinableItem, groups: Map<GroupKey, Matcher>, skip?: GroupKey): boolean {
    for (const [key, matches] of groups) {
        if (key !== skip && !matches(item)) return false;
    }
    return true;
}

function increment(counts: Map<string, number>, key: string): void {
    counts.set(key, (counts.get(key) ?? 0) + 1);
}

/**
 * @param valueAttribute value id → attribute id, CHỈ gồm các thuộc tính là bộ lọc
 *   của danh mục đang xem — value của thuộc tính khác không được đếm.
 */
export function computeRefinements(
    items: readonly RefinableItem[],
    selection: RefinementSelection,
    valueAttribute: ReadonlyMap<string, string>,
    priceBuckets: readonly PriceRange[] = [],
): RefinementResult {
    const groups = groupSelection(selection, valueAttribute);
    const brandCounts = new Map<string, number>();
    const valueCounts = new Map<string, number>();
    const priceCounts = priceBuckets.map(() => 0);
    const matchedIds: string[] = [];

    for (const item of items) {
        if (matchesAll(item, groups)) matchedIds.push(item.id);
        if (item.brandId && matchesAll(item, groups, BRAND_GROUP)) {
            increment(brandCounts, item.brandId);
        }
        for (const valueId of new Set(item.valueIds)) {
            const attributeId = valueAttribute.get(valueId);
            if (attributeId && matchesAll(item, groups, attributeId)) {
                increment(valueCounts, valueId);
            }
        }
        if (priceBuckets.length > 0 && matchesAll(item, groups, PRICE_GROUP)) {
            // Các khoảng không chồng nhau nên mỗi sản phẩm chỉ vào đúng một khoảng
            const bucket = priceBuckets.findIndex((range) => inPriceRange(item.price, range));
            if (bucket >= 0) priceCounts[bucket] += 1;
        }
    }
    return { matchedIds, brandCounts, valueCounts, priceCounts };
}
