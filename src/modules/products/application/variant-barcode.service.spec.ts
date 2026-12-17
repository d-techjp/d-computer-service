import { BadRequestException, ConflictException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import type { ProductVariantsRepository } from '../domain/product-variants.repository';
import { CreateVariantDto } from '../dto/create-variant.dto';
import { VariantBarcodeService } from './variant-barcode.service';

const JAN = '4901234567894';

const build = (owner: { id: string; sku: string; product: object | null } | null) => {
    const findBarcodeOwner = jest.fn((barcode: string, excludeId?: string) =>
        Promise.resolve(owner && barcode === JAN && owner.id !== excludeId ? owner : null),
    );
    const repository = { findBarcodeOwner } as unknown as ProductVariantsRepository;
    return { service: new VariantBarcodeService(repository), findBarcodeOwner };
};

describe('VariantBarcodeService', () => {
    it('bỏ qua dòng không có mã vạch', async () => {
        const { service, findBarcodeOwner } = build(null);
        await service.assertAvailable([{}, { barcode: null }, { barcode: null }]);
        expect(findBarcodeOwner).not.toHaveBeenCalled();
    });

    it('chặn cùng một mã cho hai phiên bản trong một lần lưu', async () => {
        const { service } = build(null);
        await expect(service.assertAvailable([{ barcode: JAN }, { barcode: JAN }])).rejects.toThrow(
            BadRequestException,
        );
    });

    it('báo rõ SKU đang giữ mã', async () => {
        const { service } = build({ id: 'a', sku: 'RAM-01', product: {} });
        const attempt = service.assertAvailable([{ id: 'b', barcode: JAN }]);
        await expect(attempt).rejects.toThrow(ConflictException);
        await expect(attempt).rejects.toThrow('RAM-01');
    });

    it('vẫn chặn khi sản phẩm giữ mã đã xoá mềm', async () => {
        const { service } = build({ id: 'a', sku: 'RAM-01', product: null });
        await expect(service.assertAvailable([{ barcode: JAN }])).rejects.toThrow('đã xoá');
    });

    it('lưu lại đúng mã của chính nó thì được', async () => {
        const { service } = build({ id: 'a', sku: 'RAM-01', product: {} });
        await expect(service.assertAvailable([{ id: 'a', barcode: JAN }])).resolves.toBeUndefined();
    });
});

describe('CreateVariantDto.barcode', () => {
    const parse = (input: object) => plainToInstance(CreateVariantDto, input).barcode;

    it('chuỗi rỗng thành null để xoá mã, không gửi thì giữ nguyên', () => {
        expect(parse({ barcode: '  ' })).toBeNull();
        expect(parse({ barcode: ' 49abc ' })).toBe('49ABC');
        expect(parse({})).toBeUndefined();
    });
});
