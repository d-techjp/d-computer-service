import { diffSnapshots, normalizeAuditValue, targetKey } from './audit-diff';

describe('audit-diff', () => {
    it('chỉ trả các trường thực sự đổi', () => {
        const changes = diffSnapshots(
            { name: 'PC D-19', values: { price: 170000, stock: 6, status: 'active' } },
            { name: 'PC D-19', values: { price: 165000, stock: 6, status: 'active' } },
        );
        expect(changes).toEqual([{ field: 'price', before: 170000, after: 165000 }]);
    });

    it('mảng so theo nội dung, không theo thứ tự', () => {
        const before = { name: null, values: { permissions: normalizeAuditValue(['b', 'a']) } };
        const after = { name: null, values: { permissions: normalizeAuditValue(['a', 'b']) } };
        expect(diffSnapshots(before, after)).toEqual([]);

        after.values.permissions = normalizeAuditValue(['a', 'b', 'c']);
        expect(diffSnapshots(before, after)).toEqual([
            { field: 'permissions', before: ['a', 'b'], after: ['a', 'b', 'c'] },
        ]);
    });

    it('tách target khỏi khoá và coi bên thiếu là null', () => {
        const changes = diffSnapshots(
            { name: 'PC', values: { [targetKey('price', 'SKU-1')]: 100 } },
            {
                name: 'PC',
                values: { [targetKey('price', 'SKU-1')]: 120, [targetKey('price', 'SKU-2')]: 90 },
            },
        );
        expect(changes).toEqual([
            { field: 'price', target: 'SKU-1', before: 100, after: 120 },
            { field: 'price', target: 'SKU-2', before: null, after: 90 },
        ]);
    });

    it('chuẩn hoá Date, undefined và object', () => {
        expect(normalizeAuditValue(new Date('2026-12-23T00:00:00.000Z'))).toBe(
            '2026-12-23T00:00:00.000Z',
        );
        expect(normalizeAuditValue(undefined)).toBeNull();
        expect(normalizeAuditValue({ a: 1 })).toBe('{"a":1}');
    });
});
