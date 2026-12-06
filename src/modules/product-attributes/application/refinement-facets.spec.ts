import { computeRefinements, type RefinableItem } from './refinement-facets';

// socket: s1700 / am5 ; series: i5 / r5
const valueAttribute = new Map([
    ['s1700', 'socket'],
    ['am5', 'socket'],
    ['i5', 'series'],
    ['r5', 'series'],
]);

const items: RefinableItem[] = [
    { id: 'p1', brandId: 'intel', valueIds: ['s1700', 'i5'] },
    { id: 'p2', brandId: 'intel', valueIds: ['s1700'] },
    { id: 'p3', brandId: 'amd', valueIds: ['am5', 'r5'] },
    { id: 'p4', brandId: null, valueIds: ['other-attr-value'] },
];

describe('computeRefinements', () => {
    it('không lọc gì: khớp tất cả, đếm theo sản phẩm', () => {
        const result = computeRefinements(items, { brandIds: [], valueIds: [] }, valueAttribute);
        expect(result.matchedIds).toEqual(['p1', 'p2', 'p3', 'p4']);
        expect(result.brandCounts).toEqual(
            new Map([
                ['intel', 2],
                ['amd', 1],
            ]),
        );
        expect(result.valueCounts.get('s1700')).toBe(2);
        // value của thuộc tính không phải bộ lọc của danh mục thì không đếm
        expect(result.valueCounts.has('other-attr-value')).toBe(false);
    });

    it('trong cùng nhóm là HOẶC', () => {
        const result = computeRefinements(
            items,
            { brandIds: ['intel', 'amd'], valueIds: [] },
            valueAttribute,
        );
        expect(result.matchedIds).toEqual(['p1', 'p2', 'p3']);
    });

    it('giữa các nhóm là VÀ', () => {
        const result = computeRefinements(
            items,
            { brandIds: ['intel'], valueIds: ['i5'] },
            valueAttribute,
        );
        expect(result.matchedIds).toEqual(['p1']);
    });

    it('số đếm của một nhóm bỏ qua bộ lọc của chính nhóm đó', () => {
        const result = computeRefinements(
            items,
            { brandIds: ['amd'], valueIds: [] },
            valueAttribute,
        );
        // Đã tích AMD nhưng Intel vẫn hiện 2 (tích thêm sẽ ra 2)
        expect(result.brandCounts.get('intel')).toBe(2);
        // Nhóm khác thì bị bộ lọc hãng thu hẹp
        expect(result.valueCounts.get('s1700')).toBeUndefined();
        expect(result.valueCounts.get('am5')).toBe(1);
    });

    it('bỏ qua value id không thuộc bộ lọc của danh mục thay vì lọc ra rỗng', () => {
        const result = computeRefinements(
            items,
            { brandIds: [], valueIds: ['deleted-value'] },
            valueAttribute,
        );
        expect(result.matchedIds).toHaveLength(4);
    });

    it('sản phẩm không có hãng không khớp khi đang lọc theo hãng', () => {
        const result = computeRefinements(
            items,
            { brandIds: ['intel'], valueIds: [] },
            valueAttribute,
        );
        expect(result.matchedIds).not.toContain('p4');
    });
});
