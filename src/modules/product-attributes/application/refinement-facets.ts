/**
 * Lõi "refinement search" (theo cách SFCC làm), viết thuần để test được và để
 * storefront dùng lại sau này:
 *   - Trong CÙNG một nhóm là HOẶC (tích AMD + Intel → ra cả hai).
 *   - Giữa các nhóm là VÀ (Intel + LGA 1700).
 *   - Số đếm của một nhóm tính theo mọi bộ lọc TRỪ chính nhóm đó, nên tích "AMD"
 *     thì "Intel" vẫn hiện số thật thay vì về 0 — người dùng biết tích thêm sẽ ra gì.
 * Đếm theo SẢN PHẨM (không theo biến thể), giống con số trên các trang mẫu.
 */

/** Một sản phẩm ứng viên: hãng + toàn bộ value id thuộc tính nó mang */
export interface RefinableItem {
    id: string;
    brandId: string | null;
    valueIds: string[];
}

export interface RefinementSelection {
    brandIds: string[];
    /** Các value id đã tích, chưa gom nhóm — gom theo `valueAttribute` bên dưới */
    valueIds: string[];
}

export interface RefinementResult {
    /** Sản phẩm khớp mọi bộ lọc, giữ thứ tự đầu vào */
    matchedIds: string[];
    brandCounts: Map<string, number>;
    valueCounts: Map<string, number>;
}

/** Nhóm bộ lọc: hãng, hoặc một thuộc tính (theo attribute id) */
type GroupKey = string;
const BRAND_GROUP: GroupKey = '__brand__';

/**
 * Gom lựa chọn thành nhóm. Value id không có trong `valueAttribute` (vừa bị xoá
 * trong lúc màn hình đang mở, hoặc không thuộc bộ lọc của danh mục) bị bỏ qua
 * thay vì lọc ra rỗng.
 */
function groupSelection(
    selection: RefinementSelection,
    valueAttribute: ReadonlyMap<string, string>,
): Map<GroupKey, Set<string>> {
    const groups = new Map<GroupKey, Set<string>>();
    if (selection.brandIds.length > 0) groups.set(BRAND_GROUP, new Set(selection.brandIds));
    for (const valueId of selection.valueIds) {
        const attributeId = valueAttribute.get(valueId);
        if (!attributeId) continue;
        const group = groups.get(attributeId) ?? new Set<string>();
        group.add(valueId);
        groups.set(attributeId, group);
    }
    return groups;
}

function matchesGroup(item: RefinableItem, key: GroupKey, allowed: Set<string>): boolean {
    if (key === BRAND_GROUP) return item.brandId !== null && allowed.has(item.brandId);
    return item.valueIds.some((valueId) => allowed.has(valueId));
}

/** Khớp mọi nhóm, trừ nhóm `skip` (dùng khi đếm cho chính nhóm đó) */
function matchesAll(
    item: RefinableItem,
    groups: Map<GroupKey, Set<string>>,
    skip?: GroupKey,
): boolean {
    for (const [key, allowed] of groups) {
        if (key !== skip && !matchesGroup(item, key, allowed)) return false;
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
): RefinementResult {
    const groups = groupSelection(selection, valueAttribute);
    const brandCounts = new Map<string, number>();
    const valueCounts = new Map<string, number>();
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
    }
    return { matchedIds, brandCounts, valueCounts };
}
