import { BadRequestException } from '@nestjs/common';
import type { BrandsService } from '../../brands/application/brands.service';
import type { CategoriesService } from '../../categories/application/categories.service';
import type { ProductVariantsRepository } from '../domain/product-variants.repository';
import { SkuSuggestionService } from './sku-suggestion.service';

function setup(existingSkus: string[], liveSkus = existingSkus) {
    const categories = {
        mouse: { name: 'マウス', slug: 'mouse', skuCode: 'MOU' },
        nocode: { name: 'ノートPC', slug: 'notebook-pc', skuCode: null },
        jp: { name: '周辺機器', slug: '', skuCode: null },
    } as Record<string, object>;
    const brands = {
        logi: { slug: 'logitech', skuCode: 'LOGI' },
        nocode: { slug: 'western-digital', skuCode: null },
    } as Record<string, object>;
    const repo = {
        findSkusByPrefix: (prefix: string) =>
            Promise.resolve(existingSkus.filter((sku) => sku.startsWith(prefix))),
        countBySku: (sku: string) => Promise.resolve(liveSkus.includes(sku) ? 1 : 0),
    };
    return new SkuSuggestionService(
        repo as unknown as ProductVariantsRepository,
        {
            findOne: (id: string) => Promise.resolve(categories[id]),
        } as unknown as CategoriesService,
        { findOne: (id: string) => Promise.resolve(brands[id]) } as unknown as BrandsService,
    );
}

describe('SkuSuggestionService.suggest', () => {
    it('số đầu tiên của một cặp danh mục-hãng là 0001', async () => {
        await expect(setup([]).suggest('mouse', 'logi')).resolves.toEqual({
            sku: 'MOU-LOGI-0001',
            prefix: 'MOU-LOGI-',
            categoryCode: 'MOU',
            brandCode: 'LOGI',
        });
    });

    it('lấy số lớn nhất + 1, tính cả SKU biến thể và bỏ qua SKU gõ tay lệch chuẩn', async () => {
        const service = setup(['MOU-LOGI-0002', 'MOU-LOGI-0007-BLK', 'MOU-LOGI-OLD']);
        await expect(service.suggest('mouse', 'logi')).resolves.toMatchObject({
            sku: 'MOU-LOGI-0008',
        });
    });

    it('không cấp lại số của biến thể đã xoá mềm', async () => {
        const service = setup(['MOU-LOGI-0009'], []);
        await expect(service.suggest('mouse', 'logi')).resolves.toMatchObject({
            sku: 'MOU-LOGI-0010',
        });
    });

    it('không hãng → {DANH MỤC}-{SỐ}, không lẫn dãy số của các hãng', async () => {
        const service = setup(['MOU-LOGI-0030', 'MOU-0004']);
        await expect(service.suggest('mouse')).resolves.toMatchObject({ sku: 'MOU-0005' });
    });

    it('mã chưa đặt thì suy từ slug', async () => {
        await expect(setup([]).suggest('nocode', 'nocode')).resolves.toMatchObject({
            sku: 'NP-WD-0001',
        });
    });

    it('danh mục không suy được mã thì báo đặt mã trước', async () => {
        await expect(setup([]).suggest('jp')).rejects.toBeInstanceOf(BadRequestException);
    });
});

describe('SkuSuggestionService.checkAvailability', () => {
    it('chuẩn hoá rồi kiểm tra ký tự và trùng', async () => {
        const service = setup(['MOU-LOGI-0001']);
        await expect(service.checkAvailability(' mou-logi-0001 ')).resolves.toEqual({
            sku: 'MOU-LOGI-0001',
            validFormat: true,
            available: false,
        });
        await expect(service.checkAvailability('PC 01')).resolves.toMatchObject({
            validFormat: false,
            available: false,
        });
    });
});
