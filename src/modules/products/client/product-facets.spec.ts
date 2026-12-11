import type { EffectiveRefinementDto } from '../../product-attributes/dto/refinement-response.dto';
import type { ProductFacetCandidate } from '../domain/products.repository';
import { hasFacetSelection, refineProducts } from './product-facets';

const candidate = (
    id: string,
    brand: string | null,
    price: number | null,
): ProductFacetCandidate => ({
    id,
    brandId: brand ? `id-${brand}` : null,
    brandName: brand ? brand.toUpperCase() : null,
    brandSlug: brand,
    price,
});

const candidates = [
    candidate('p1', 'asus', 8_000),
    candidate('p2', 'asus', 120_000),
    candidate('p3', 'msi', 130_000),
    candidate('p4', null, null),
];

const refinements = [
    {
        attribute: {
            id: 'socket',
            code: 'socket',
            name: 'Socket',
            values: [
                { id: 'am5', value: 'AM5' },
                { id: 'lga1700', value: 'LGA 1700' },
                { id: 'unused', value: 'Không ai mang' },
            ],
        },
        inheritedFrom: null,
    },
] as unknown as EffectiveRefinementDto[];

const valuesByProduct = new Map([
    ['p2', ['am5']],
    ['p3', ['lga1700']],
]);

const none = { brandSlugs: [], valueIds: [], priceRanges: [] };

describe('refineProducts', () => {
    it('không chọn gì: khớp tất cả, chỉ hiện lựa chọn có hàng', () => {
        const { matchedIds, facets } = refineProducts(
            candidates,
            refinements,
            valuesByProduct,
            none,
        );
        expect(matchedIds).toEqual(['p1', 'p2', 'p3', 'p4']);
        expect(facets.total).toBe(4);
        expect(facets.brands).toEqual([
            { id: 'id-asus', label: 'ASUS', slug: 'asus', count: 2, selected: false },
            { id: 'id-msi', label: 'MSI', slug: 'msi', count: 1, selected: false },
        ]);
        expect(facets.attributes[0].values.map((value) => value.id)).toEqual(['am5', 'lga1700']);
        // p4 không có giá nên không nằm trong khoảng nào; khoảng trống bị ẩn
        expect(facets.priceRanges).toEqual([
            { key: '5000-10000', min: 5_000, max: 10_000, count: 1, selected: false },
            { key: '100000-150000', min: 100_000, max: 150_000, count: 2, selected: false },
        ]);
    });

    it('chọn khoảng giá: lọc danh sách, thu hẹp hãng, giữ số đếm các khoảng giá', () => {
        const { matchedIds, facets } = refineProducts(candidates, refinements, valuesByProduct, {
            ...none,
            priceRanges: ['100000-150000'],
        });
        expect(matchedIds).toEqual(['p2', 'p3']);
        expect(facets.brands.map((brand) => [brand.slug, brand.count])).toEqual([
            ['asus', 1],
            ['msi', 1],
        ]);
        expect(facets.priceRanges.map((range) => [range.key, range.count, range.selected])).toEqual(
            [
                ['5000-10000', 1, false],
                ['100000-150000', 2, true],
            ],
        );
    });

    it('hãng + thuộc tính là VÀ; lựa chọn đang tích vẫn hiện dù đếm 0', () => {
        const { matchedIds, facets } = refineProducts(candidates, refinements, valuesByProduct, {
            brandSlugs: ['asus'],
            valueIds: ['lga1700'],
            priceRanges: [],
        });
        expect(matchedIds).toEqual([]);
        expect(facets.attributes[0].values).toEqual([
            { id: 'am5', label: 'AM5', count: 1, selected: false },
            { id: 'lga1700', label: 'LGA 1700', count: 0, selected: true },
        ]);
    });

    it('slug hãng lạ ra rỗng chứ không bỏ bộ lọc; khoảng giá sai dạng bị bỏ qua', () => {
        const unknownBrand = { ...none, brandSlugs: ['khong-co'] };
        expect(
            refineProducts(candidates, refinements, valuesByProduct, unknownBrand).matchedIds,
        ).toEqual([]);

        const badRange = { ...none, priceRanges: ['abc'] };
        expect(
            refineProducts(candidates, refinements, valuesByProduct, badRange).matchedIds,
        ).toHaveLength(4);
    });
});

describe('hasFacetSelection', () => {
    it('chỉ true khi có ít nhất một nhóm được chọn', () => {
        expect(hasFacetSelection(none)).toBe(false);
        expect(hasFacetSelection({ ...none, priceRanges: ['0-5000'] })).toBe(true);
    });
});
