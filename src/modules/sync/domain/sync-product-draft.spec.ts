import type { SyncAttributeDto } from '../dto/sync-reference.dto';
import { findMissingAttributes, flattenCategories, toDescriptionHtml } from './sync-product-draft';

const attribute = (id: string, valueIds: string[], allowMultiple = false): SyncAttributeDto => ({
    id,
    code: id,
    name: id,
    allowMultiple,
    values: valueIds.map((valueId) => ({ id: valueId, value: valueId })),
});

describe('findMissingAttributes', () => {
    const attributes = [attribute('type', ['ddr4', 'ddr5']), attribute('bus', ['5600'])];

    it('trả các thuộc tính còn trống', () => {
        expect(findMissingAttributes(attributes, ['ddr5']).map(({ id }) => id)).toEqual(['bus']);
        expect(findMissingAttributes(attributes, ['ddr5', '5600'])).toEqual([]);
    });

    it('từ chối giá trị ngoài danh mục', () => {
        expect(() => findMissingAttributes(attributes, ['lga1700'])).toThrow('không thuộc bộ lọc');
        expect(() => findMissingAttributes([], ['ddr5'])).toThrow('không thuộc bộ lọc');
    });

    it('chỉ cho chọn nhiều khi thuộc tính cho phép', () => {
        expect(() => findMissingAttributes(attributes, ['ddr4', 'ddr5'])).toThrow('một giá trị');
        const multiple = [attribute('type', ['ddr4', 'ddr5'], true)];
        expect(findMissingAttributes(multiple, ['ddr4', 'ddr5'])).toEqual([]);
    });
});

it('flattenCategories kèm đường dẫn từ gốc', () => {
    const child = { id: '2', name: 'メモリ', parentId: '1', children: [] };
    const tree = [{ id: '1', name: 'PCパーツ', parentId: null, children: [child] }];
    expect(flattenCategories(tree).map(({ path }) => path)).toEqual([
        'PCパーツ',
        'PCパーツ > メモリ',
    ]);
});

it('toDescriptionHtml vô hiệu hoá thẻ và tách đoạn theo dòng', () => {
    expect(toDescriptionHtml('Dòng 1\n\n<script>alert("x")</script>')).toBe(
        '<p>Dòng 1</p><p>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;</p>',
    );
});
