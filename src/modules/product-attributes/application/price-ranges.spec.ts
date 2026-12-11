import { computeRefinements, type RefinableItem } from './refinement-facets';
import { PRICE_BUCKETS, inPriceRange, parsePriceRange, priceRangeKey } from './price-ranges';

describe('price ranges', () => {
    it('thang giá liền nhau, khoảng cuối không giới hạn trên', () => {
        PRICE_BUCKETS.slice(1).forEach((bucket, index) => {
            expect(bucket.min).toBe(PRICE_BUCKETS[index].max);
        });
        expect(PRICE_BUCKETS[PRICE_BUCKETS.length - 1].max).toBeNull();
    });

    it('key đi-về qua parse', () => {
        for (const bucket of PRICE_BUCKETS) {
            expect(parsePriceRange(priceRangeKey(bucket))).toEqual(bucket);
        }
    });

    it('bỏ chuỗi sai dạng và khoảng rỗng', () => {
        expect(parsePriceRange('abc')).toBeNull();
        expect(parsePriceRange('100')).toBeNull();
        expect(parsePriceRange('500-100')).toBeNull();
    });

    it('gồm cận dưới, không gồm cận trên; không có giá thì không thuộc khoảng nào', () => {
        const range = { min: 10_000, max: 30_000 };
        expect(inPriceRange(10_000, range)).toBe(true);
        expect(inPriceRange(30_000, range)).toBe(false);
        expect(inPriceRange(null, range)).toBe(false);
        expect(inPriceRange(0, { min: 0, max: 5_000 })).toBe(true);
    });
});

describe('computeRefinements — nhóm khoảng giá', () => {
    const buckets = [
        { min: 0, max: 100 },
        { min: 100, max: 200 },
        { min: 200, max: null },
    ];
    const items: RefinableItem[] = [
        { id: 'a', brandId: 'x', valueIds: [], price: 50 },
        { id: 'b', brandId: 'x', valueIds: [], price: 150 },
        { id: 'c', brandId: 'y', valueIds: [], price: 250 },
        { id: 'd', brandId: 'y', valueIds: [], price: null },
    ];
    const none = new Map<string, string>();

    it('đếm mỗi sản phẩm vào đúng một khoảng, bỏ sản phẩm không có giá', () => {
        const result = computeRefinements(items, { brandIds: [], valueIds: [] }, none, buckets);
        expect(result.priceCounts).toEqual([1, 1, 1]);
        expect(result.matchedIds).toEqual(['a', 'b', 'c', 'd']);
    });

    it('nhiều khoảng là HOẶC; số đếm khoảng giá không bị chính nó thu hẹp', () => {
        const selection = { brandIds: [], valueIds: [], priceRanges: [buckets[0], buckets[2]] };
        const result = computeRefinements(items, selection, none, buckets);
        expect(result.matchedIds).toEqual(['a', 'c']);
        expect(result.priceCounts).toEqual([1, 1, 1]);
        // Nhóm khác thì bị khoảng giá thu hẹp
        expect(result.brandCounts).toEqual(
            new Map([
                ['x', 1],
                ['y', 1],
            ]),
        );
    });

    it('hãng thu hẹp số đếm khoảng giá', () => {
        const selection = { brandIds: ['x'], valueIds: [] };
        expect(computeRefinements(items, selection, none, buckets).priceCounts).toEqual([1, 1, 0]);
    });
});
