/**
 * Khoảng giá của bộ lọc storefront. Một thang cố định theo JPY cho mọi danh mục:
 * khoảng nào không có sản phẩm thì bộ lọc tự ẩn, nên danh mục phụ kiện chỉ hiện
 * các nấc thấp còn PC chỉ hiện các nấc cao — không cần admin cấu hình từng danh mục.
 */
export interface PriceRange {
    /** Từ (gồm) */
    min: number;
    /** Đến (KHÔNG gồm); null = không giới hạn trên */
    max: number | null;
}

const PRICE_STEPS = [0, 5_000, 10_000, 30_000, 50_000, 100_000, 150_000, 200_000, 300_000];

export const PRICE_BUCKETS: readonly PriceRange[] = PRICE_STEPS.map((min, index) => ({
    min,
    max: PRICE_STEPS[index + 1] ?? null,
}));

/** Dạng trên URL: `50000-100000`, khoảng cuối để trống vế phải (`300000-`) */
export const PRICE_RANGE_PATTERN = /^\d{1,9}-\d{0,9}$/;

export function priceRangeKey(range: PriceRange): string {
    return `${range.min}-${range.max ?? ''}`;
}

/** Chuỗi sai dạng hoặc khoảng rỗng (max <= min) trả null để phía gọi bỏ qua */
export function parsePriceRange(raw: string): PriceRange | null {
    if (!PRICE_RANGE_PATTERN.test(raw)) return null;
    const [minPart, maxPart] = raw.split('-');
    const min = Number(minPart);
    const max = maxPart === '' ? null : Number(maxPart);
    return max !== null && max <= min ? null : { min, max };
}

export function inPriceRange(price: number | null | undefined, range: PriceRange): boolean {
    if (price === null || price === undefined) return false;
    return price >= range.min && (range.max === null || price < range.max);
}
