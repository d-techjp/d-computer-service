import { ConflictException } from '@nestjs/common';
import { deriveSkuCode, resolveSkuCode, SKU_RULE } from './sku-code.util';

describe('deriveSkuCode', () => {
    it.each([
        ['MSI', 'MSI'],
        ['ASUS', 'ASUS'],
        ['logitech', 'LOGI'],
        ['cooler-master', 'CM'],
        ['Western Digital', 'WD'],
        ['G.SKILL', 'GSKI'],
        ['new-gaming-pc', 'NGP'],
        ['マウス', ''],
    ])('%s → %s', (source, expected) => {
        expect(deriveSkuCode(source)).toBe(expected);
    });
});

describe('resolveSkuCode', () => {
    const taken = (codes: string[]) => (code: string) =>
        Promise.resolve(codes.includes(code) ? 1 : 0);

    it('tự sinh, trùng thì nối hậu tố số', async () => {
        await expect(resolveSkuCode(undefined, 'logitech', taken([]))).resolves.toBe('LOGI');
        await expect(resolveSkuCode(undefined, 'logitech', taken(['LOGI']))).resolves.toBe('LOGI2');
    });

    it('mã admin tự đặt bị trùng thì báo lỗi, không tự đổi', async () => {
        await expect(resolveSkuCode('MOU', 'mouse', taken(['MOU']))).rejects.toBeInstanceOf(
            ConflictException,
        );
    });

    it('không sinh được từ tên tiếng Nhật thì bắt nhập tay', async () => {
        await expect(resolveSkuCode(undefined, 'マウス', taken([]))).rejects.toThrow(
            'Không tự sinh được mã SKU',
        );
    });
});

describe('SKU_RULE', () => {
    it.each(['NGPC-DT-0021', 'MOU-LOGI-0007-BLK', 'PC01'])('chấp nhận %s', (sku) => {
        expect(SKU_RULE.test(sku)).toBe(true);
    });

    it.each(['PC 01', 'pc-01', 'A--B', '-AB', 'AB-', 'ÁB'])('từ chối %s', (sku) => {
        expect(SKU_RULE.test(sku)).toBe(false);
    });
});
