import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateSyncProductDto } from './create-sync-product.dto';
import { CreateSyncMovementDto } from './sync-movement.dto';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const PRODUCT = { name: 'Samsung DDR5', price: '15000', condition: 'new', categoryId: ID };

const check = <T extends object>(type: new () => T, data: object) => {
    const dto = plainToInstance(type, data);
    return { dto, invalid: validateSync(dto).map(({ property }) => property) };
};

describe('CreateSyncProductDto', () => {
    it('form-data: đổi số, bỏ chuỗi rỗng, viết hoa mã', () => {
        const { dto, invalid } = check(CreateSyncProductDto, {
            ...PRODUCT,
            brandId: '',
            barcode: ' ',
            sku: 'mem-0001',
            attributeValueIds: JSON.stringify([ID]),
        });
        expect(invalid).toEqual([]);
        expect(dto).toMatchObject({ price: 15000, sku: 'MEM-0001', attributeValueIds: [ID] });
        expect(dto.barcode).toBeUndefined();
        expect(dto.brandId).toBeUndefined();
    });

    it('bắt buộc giá và tình trạng, không nhận ảnh dạng URL', () => {
        expect(
            check(CreateSyncProductDto, {
                ...PRODUCT,
                price: '',
                condition: undefined,
                images: ['https://example.com/a.jpg'],
            }).invalid,
        ).toEqual(expect.arrayContaining(['price', 'condition', 'images']));
    });
});

describe('CreateSyncMovementDto', () => {
    it('mỗi loại đòi đúng trường của nó', () => {
        const invalid = (data: object) =>
            check(CreateSyncMovementDto, { variantId: ID, ...data }).invalid;
        expect(invalid({ type: 'in' })).toEqual(['reason', 'quantity']);
        expect(invalid({ type: 'stocktake' })).toEqual(['countedOnHand', 'expectedOnHand']);
        expect(invalid({ type: 'in', reason: 'purchase', quantity: 1 })).toEqual([]);
        expect(invalid({ type: 'stocktake', countedOnHand: 0, expectedOnHand: 1 })).toEqual([]);
    });
});
