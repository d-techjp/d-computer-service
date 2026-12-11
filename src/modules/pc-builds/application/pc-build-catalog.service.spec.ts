import type { EffectiveRefinementDto } from '../../product-attributes/dto/refinement-response.dto';
import type { CatalogCandidate } from '../domain/pc-build-catalog.repository';
import { buildFacets } from './pc-build-catalog.service';

const candidates: CatalogCandidate[] = [
    { id: 'p1', brandId: 'intel', brandName: 'Intel', valueIds: ['s1700'] },
    { id: 'p2', brandId: 'amd', brandName: 'AMD', valueIds: ['am5'] },
];

const refinements = [
    {
        attribute: {
            id: 'socket',
            code: 'socket',
            name: 'Socket',
            values: [
                { id: 's1851', value: 'LGA 1851' },
                { id: 's1700', value: 'LGA 1700' },
                { id: 'am5', value: 'AM5' },
            ],
        },
        inheritedFrom: null,
    },
    {
        attribute: {
            id: 'chipset',
            code: 'chipset',
            name: 'Chipset',
            values: [{ id: 'z790', value: 'Z790' }],
        },
        inheritedFrom: null,
    },
] as unknown as EffectiveRefinementDto[];

describe('buildFacets', () => {
    it('ẩn giá trị đếm 0 chưa tích, giữ thứ tự giá trị của thuộc tính, sắp hãng theo tên', () => {
        const facets = buildFacets(
            candidates,
            refinements,
            {
                matchedIds: ['p1', 'p2'],
                priceCounts: [],
                brandCounts: new Map([
                    ['intel', 1],
                    ['amd', 1],
                ]),
                valueCounts: new Map([
                    ['s1700', 1],
                    ['am5', 1],
                ]),
            },
            { brandIds: [], valueIds: [] },
        );

        expect(facets.brands.map((b) => b.label)).toEqual(['AMD', 'Intel']);
        expect(facets.attributes).toHaveLength(1); // chipset không còn giá trị nào -> bỏ cả nhóm
        expect(facets.attributes[0].values.map((v) => v.label)).toEqual(['LGA 1700', 'AM5']);
    });

    it('giá trị đang tích vẫn hiện dù đếm 0, để còn bỏ tích', () => {
        const facets = buildFacets(
            candidates,
            refinements,
            { matchedIds: [], brandCounts: new Map(), valueCounts: new Map(), priceCounts: [] },
            { brandIds: ['intel'], valueIds: ['s1851'] },
        );

        expect(facets.brands).toEqual([{ id: 'intel', label: 'Intel', count: 0, selected: true }]);
        expect(facets.attributes[0].values).toEqual([
            { id: 's1851', label: 'LGA 1851', count: 0, selected: true },
        ]);
    });
});
