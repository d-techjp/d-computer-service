import { NotFoundException } from '@nestjs/common';
import type { ProductVariantsRepository } from '../domain/product-variants.repository';
import type { ProductVariant } from '../entities/product-variant.entity';
import { VariantLookupService } from './variant-lookup.service';

const variant = (id: string, sku: string, barcode: string | null = null) =>
    ({ id, sku, barcode }) as ProductVariant;

function setup(rows: ProductVariant[]) {
    const repo = {
        findBySku: jest.fn((sku: string) =>
            Promise.resolve(rows.find((row) => row.sku === sku) ?? null),
        ),
        findByBarcode: jest.fn((barcode: string) =>
            Promise.resolve(rows.find((row) => row.barcode === barcode) ?? null),
        ),
    };
    const service = new VariantLookupService(repo as unknown as ProductVariantsRepository);
    return { service, repo };
}

describe('VariantLookupService.findByCode', () => {
    it('tìm theo SKU, chuẩn hoá khoảng trắng và chữ thường từ máy quét', async () => {
        const { service, repo } = setup([variant('v1', 'DELL-V3520-I5')]);
        await expect(service.findByCode('  dell-v3520-i5 \n')).resolves.toMatchObject({
            id: 'v1',
        });
        expect(repo.findBySku).toHaveBeenCalledWith('DELL-V3520-I5');
        expect(repo.findByBarcode).not.toHaveBeenCalled();
    });

    it('không khớp SKU thì thử mã vạch JAN', async () => {
        const { service } = setup([variant('v2', 'MOUSE-01', '4549995123456')]);
        await expect(service.findByCode('4549995123456')).resolves.toMatchObject({ id: 'v2' });
    });

    it('SKU thắng barcode khi hai biến thể trùng chuỗi', async () => {
        const { service } = setup([
            variant('by-barcode', 'OTHER', 'ABC123'),
            variant('by-sku', 'ABC123'),
        ]);
        await expect(service.findByCode('abc123')).resolves.toMatchObject({ id: 'by-sku' });
    });

    it('không thấy thì 404', async () => {
        const { service } = setup([]);
        await expect(service.findByCode('NOPE')).rejects.toBeInstanceOf(NotFoundException);
    });
});
