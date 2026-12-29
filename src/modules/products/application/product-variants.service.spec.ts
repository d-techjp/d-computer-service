import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { InventoryService } from '../../inventory/application/inventory.service';
import type { UploadsService } from '../../uploads/uploads.service';
import type { ProductBundleItemsRepository } from '../domain/product-bundle-items.repository';
import type { ProductOptionsRepository } from '../domain/product-options.repository';
import type { ProductVariantsRepository } from '../domain/product-variants.repository';
import type { ProductsRepository } from '../domain/products.repository';
import type { CreateVariantDto } from '../dto/create-variant.dto';
import { BundleInventoryPolicy, type ProductVariant } from '../entities/product-variant.entity';
import { ProductType } from '../entities/product.entity';
import type { ProductBundlesService } from './product-bundles.service';
import { ProductVariantsService } from './product-variants.service';
import type { VariantBarcodeService } from './variant-barcode.service';

// Spec chỉ cần kiểu của các service này; module thật kéo theo R2, TypeORM, Redis
jest.mock('../../inventory/application/inventory.service', () => ({
    InventoryService: class {},
}));
jest.mock('../../uploads/uploads.service', () => ({ UploadsService: class {} }));
jest.mock('./product-bundles.service', () => ({ ProductBundlesService: class {} }));
jest.mock('./variant-barcode.service', () => ({ VariantBarcodeService: class {} }));

const PRODUCT_ID = 'p-1';

function variant(id: string, overrides: Partial<ProductVariant> = {}): ProductVariant {
    return {
        id,
        productId: PRODUCT_ID,
        name: id,
        sku: `SKU-${id}`,
        price: 1000,
        compareAtPrice: null,
        stock: 10,
        soldCount: 3,
        isDefault: false,
        isActive: true,
        images: [],
        bundleInventoryPolicy: null,
        optionValues: [],
        product: { id: PRODUCT_ID, productType: ProductType.STANDARD },
        ...overrides,
    } as ProductVariant;
}

function setup(
    variants: ProductVariant[] = [variant('a'), variant('b')],
    options: { productType?: ProductType; takenSkus?: string[]; componentOf?: string[] } = {},
) {
    let rows = [...variants];
    const variantsRepository = {
        create: jest.fn((data: Partial<ProductVariant>) => ({ id: 'new', ...data })),
        save: jest.fn((item: ProductVariant) => {
            if (!rows.includes(item)) rows.push(item);
            return Promise.resolve(item);
        }),
        saveMany: jest.fn((items: ProductVariant[]) => Promise.resolve(items)),
        saveDetails: jest.fn((items: ProductVariant[], _stockSetIds: ReadonlySet<string>) =>
            Promise.resolve(items),
        ),
        findById: jest.fn((id: string) =>
            Promise.resolve(rows.find((item) => item.id === id) ?? null),
        ),
        findByProductId: jest.fn(() => Promise.resolve(rows)),
        countByProductId: jest.fn(() => Promise.resolve(rows.length)),
        countBySku: jest.fn((sku: string) =>
            Promise.resolve(options.takenSkus?.includes(sku) ? 1 : 0),
        ),
        clearDefaultFlag: jest.fn().mockResolvedValue(undefined),
        softRemove: jest.fn((item: ProductVariant) => {
            rows = rows.filter((candidate) => candidate !== item);
            return Promise.resolve();
        }),
    };
    const productsRepository = {
        findById: jest.fn((id: string) =>
            Promise.resolve(
                id === PRODUCT_ID
                    ? { id, name: 'PC', productType: options.productType ?? ProductType.STANDARD }
                    : null,
            ),
        ),
        refreshAggregates: jest.fn().mockResolvedValue(undefined),
    };
    const optionsRepository = { findByProductId: jest.fn().mockResolvedValue([]) };
    const bundleItemsRepository = {
        countByComponentVariantId: jest.fn((id: string) =>
            Promise.resolve(options.componentOf?.includes(id) ? 1 : 0),
        ),
    };
    const bundlesService = { refreshBundlesContaining: jest.fn().mockResolvedValue(undefined) };
    const inventoryService = { adjustStock: jest.fn().mockResolvedValue({}) };
    const barcodeService = { assertAvailable: jest.fn().mockResolvedValue(undefined) };

    const service = new ProductVariantsService(
        variantsRepository as unknown as ProductVariantsRepository,
        productsRepository as unknown as ProductsRepository,
        optionsRepository as unknown as ProductOptionsRepository,
        bundleItemsRepository as unknown as ProductBundleItemsRepository,
        bundlesService as unknown as ProductBundlesService,
        {} as UploadsService,
        inventoryService as unknown as InventoryService,
        barcodeService as unknown as VariantBarcodeService,
    );
    /** Tập id được phép ghi `stock` trong lần `saveDetails` gần nhất */
    const stockSetIds = () => [...(variantsRepository.saveDetails.mock.calls.at(-1)?.[1] ?? [])];
    return {
        service,
        variantsRepository,
        productsRepository,
        optionsRepository,
        bundlesService,
        inventoryService,
        stockSetIds,
    };
}

describe('ProductVariantsService.adjustStock', () => {
    it('giao việc cộng/trừ kho cho InventoryService (khoá dòng + sổ kho), không tự ghi', async () => {
        const { service, inventoryService, variantsRepository, bundlesService } = setup();

        await service.adjustStock('a', -2, 'Kiểm kê', 'admin-1');

        expect(inventoryService.adjustStock).toHaveBeenCalledWith('a', -2, {
            performedById: 'admin-1',
            note: 'Kiểm kê',
        });
        expect(variantsRepository.save).not.toHaveBeenCalled();
        expect(variantsRepository.saveDetails).not.toHaveBeenCalled();
        expect(bundlesService.refreshBundlesContaining).toHaveBeenCalledWith(['a']);
    });

    it('InventoryService từ chối (không đủ tồn) thì ném nguyên lỗi', async () => {
        const { service, inventoryService, bundlesService } = setup();
        const failure = new BadRequestException('Tồn kho không đủ');
        inventoryService.adjustStock.mockRejectedValue(failure);

        await expect(service.adjustStock('a', -99)).rejects.toBe(failure);
        expect(bundlesService.refreshBundlesContaining).not.toHaveBeenCalled();
    });
});

describe('ProductVariantsService.update', () => {
    it('sửa giá thì không ghi tồn kho (đơn hàng có thể vừa trừ kho xong)', async () => {
        const { service, variantsRepository, stockSetIds, productsRepository } = setup();

        await service.update('a', { price: 1200 });

        expect(variantsRepository.saveDetails).toHaveBeenCalledWith(
            [expect.objectContaining({ id: 'a', price: 1200 })],
            expect.any(Set),
        );
        expect(stockSetIds()).toEqual([]);
        expect(variantsRepository.save).not.toHaveBeenCalled();
        expect(productsRepository.refreshAggregates).toHaveBeenCalledWith(PRODUCT_ID);
    });

    it('admin gửi stock thì mới cho ghi tồn kho của đúng biến thể đó', async () => {
        const { service, stockSetIds } = setup();

        await service.update('a', { stock: 7 });

        expect(stockSetIds()).toEqual(['a']);
    });

    it('không đặt tồn kho trực tiếp cho combo suy từ thành phần', async () => {
        const combo = variant('a', {
            bundleInventoryPolicy: BundleInventoryPolicy.DERIVED_FROM_COMPONENTS,
            product: { productType: ProductType.BUNDLE } as never,
        });
        const { service, variantsRepository } = setup([combo]);

        await expect(service.update('a', { stock: 5 })).rejects.toBeInstanceOf(BadRequestException);
        expect(variantsRepository.saveDetails).not.toHaveBeenCalled();
    });

    it.each([
        ['giá gạch thấp hơn giá bán mới', { price: 2000 }, { compareAtPrice: 1500 }],
        ['giá gạch mới thấp hơn giá bán', { compareAtPrice: 900 }, {}],
    ])('%s thì 400', async (_label, dto, current) => {
        const { service, variantsRepository } = setup([variant('a', current)]);

        await expect(service.update('a', dto)).rejects.toThrow('compareAtPrice');
        expect(variantsRepository.saveDetails).not.toHaveBeenCalled();
    });

    it('đổi sang SKU đã có thì 409; giữ nguyên SKU thì không kiểm tra', async () => {
        const { service, variantsRepository } = setup(undefined, { takenSkus: ['SKU-b'] });

        await expect(service.update('a', { sku: 'SKU-b' })).rejects.toBeInstanceOf(
            ConflictException,
        );

        await service.update('a', { sku: 'SKU-a' });
        expect(variantsRepository.countBySku).toHaveBeenCalledTimes(1);
    });

    it('đặt làm mặc định thì bỏ cờ ở các biến thể khác trước khi lưu', async () => {
        const { service, variantsRepository } = setup();

        await service.update('a', { isDefault: true });

        expect(variantsRepository.clearDefaultFlag).toHaveBeenCalledWith(PRODUCT_ID, 'a');
        expect(variantsRepository.clearDefaultFlag.mock.invocationCallOrder[0]).toBeLessThan(
            variantsRepository.saveDetails.mock.invocationCallOrder[0],
        );
    });

    it('sản phẩm thường không nhận bundleInventoryPolicy', async () => {
        const { service } = setup();

        await expect(
            service.update('a', { bundleInventoryPolicy: BundleInventoryPolicy.OWN_STOCK }),
        ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('biến thể không tồn tại thì 404', async () => {
        const { service } = setup();

        await expect(service.update('missing', { price: 1 })).rejects.toBeInstanceOf(
            NotFoundException,
        );
    });
});

describe('ProductVariantsService.bulkUpdate', () => {
    it('chỉ ghi tồn kho cho những dòng admin có gửi stock', async () => {
        const { service, variantsRepository, stockSetIds, bundlesService } = setup();

        await service.bulkUpdate(PRODUCT_ID, [
            { id: 'a', price: 1500 },
            { id: 'b', stock: 4 },
        ]);

        expect(stockSetIds()).toEqual(['b']);
        expect(variantsRepository.saveDetails.mock.calls[0][0]).toEqual([
            expect.objectContaining({ id: 'a', price: 1500, stock: 10 }),
            expect.objectContaining({ id: 'b', stock: 4 }),
        ]);
        expect(bundlesService.refreshBundlesContaining).toHaveBeenCalledWith(['a', 'b']);
    });

    it('đổi biến thể mặc định thì bỏ cờ ở dòng cũ đang nằm trong cùng lần lưu', async () => {
        const { service, variantsRepository } = setup([
            variant('a', { isDefault: true }),
            variant('b'),
        ]);

        await service.bulkUpdate(PRODUCT_ID, [
            { id: 'a', position: 1 },
            { id: 'b', isDefault: true },
        ]);

        expect(variantsRepository.clearDefaultFlag).toHaveBeenCalledWith(PRODUCT_ID, 'b');
        expect(variantsRepository.saveDetails.mock.calls[0][0]).toEqual([
            expect.objectContaining({ id: 'a', isDefault: false }),
            expect.objectContaining({ id: 'b', isDefault: true }),
        ]);
    });

    it.each([
        ['id trùng nhau', [{ id: 'a' }, { id: 'a' }]],
        ['biến thể của sản phẩm khác', [{ id: 'zzz' }]],
        [
            'hai biến thể mặc định',
            [
                { id: 'a', isDefault: true },
                { id: 'b', isDefault: true },
            ],
        ],
        [
            'hai dòng đổi sang cùng một SKU',
            [
                { id: 'a', sku: 'NEW' },
                { id: 'b', sku: 'NEW' },
            ],
        ],
        ['giá gạch thấp hơn giá bán', [{ id: 'a', price: 500, compareAtPrice: 400 }]],
    ])('%s thì 400 và không lưu dòng nào', async (_label, items) => {
        const { service, variantsRepository } = setup();

        await expect(service.bulkUpdate(PRODUCT_ID, items)).rejects.toBeInstanceOf(
            BadRequestException,
        );
        expect(variantsRepository.saveDetails).not.toHaveBeenCalled();
    });

    it('SKU mới đã thuộc sản phẩm khác thì 409', async () => {
        const { service } = setup(undefined, { takenSkus: ['TAKEN'] });

        await expect(
            service.bulkUpdate(PRODUCT_ID, [{ id: 'a', sku: 'TAKEN' }]),
        ).rejects.toBeInstanceOf(ConflictException);
    });

    it('sản phẩm không tồn tại thì 404', async () => {
        const { service } = setup();

        await expect(service.bulkUpdate('missing', [])).rejects.toBeInstanceOf(NotFoundException);
    });
});

describe('ProductVariantsService.create', () => {
    const dto = (overrides: Partial<CreateVariantDto> = {}) => ({
        sku: 'NEW',
        price: 1000,
        ...overrides,
    });

    it('biến thể của combo bắt buộc khai cách tính tồn kho', async () => {
        const { service, variantsRepository } = setup(undefined, {
            productType: ProductType.BUNDLE,
        });

        await expect(service.create(PRODUCT_ID, dto())).rejects.toThrow('bundleInventoryPolicy');
        expect(variantsRepository.save).not.toHaveBeenCalled();
    });

    it('dịch vụ mặc định không theo dõi kho, hàng hoá thì có', async () => {
        const serviceProduct = setup(undefined, { productType: ProductType.SERVICE });
        await serviceProduct.service.create(PRODUCT_ID, dto());
        expect(serviceProduct.variantsRepository.create).toHaveBeenCalledWith(
            expect.objectContaining({ trackInventory: false }),
        );

        const standard = setup();
        await standard.service.create(PRODUCT_ID, dto());
        expect(standard.variantsRepository.create).toHaveBeenCalledWith(
            expect.objectContaining({ trackInventory: true, name: 'PC', isDefault: false }),
        );
    });

    it('SKU đã tồn tại thì 409', async () => {
        const { service } = setup(undefined, { takenSkus: ['NEW'] });

        await expect(service.create(PRODUCT_ID, dto())).rejects.toBeInstanceOf(ConflictException);
    });
});

describe('ProductVariantsService.buildForNewProduct', () => {
    it('đúng một biến thể mặc định: cái được đánh dấu, không có thì cái đầu tiên', async () => {
        const { service } = setup();
        const inputs = (flags: Array<boolean | undefined>) =>
            flags.map((isDefault, index) => ({ sku: `S${index}`, price: 1, isDefault }));

        const marked = await service.buildForNewProduct(
            ProductType.STANDARD,
            'PC',
            inputs([undefined, true, undefined]),
        );
        expect(marked.map((item) => item.isDefault)).toEqual([false, true, false]);

        const unmarked = await service.buildForNewProduct(
            ProductType.STANDARD,
            'PC',
            inputs([undefined, undefined]),
        );
        expect(unmarked.map((item) => item.isDefault)).toEqual([true, false]);
    });

    it('SKU trùng nhau trong cùng sản phẩm thì 400', async () => {
        const { service } = setup();

        await expect(
            service.buildForNewProduct(ProductType.STANDARD, 'PC', [
                { sku: 'X', price: 1 },
                { sku: 'X', price: 2 },
            ] as CreateVariantDto[]),
        ).rejects.toBeInstanceOf(BadRequestException);
    });
});

describe('ProductVariantsService.remove', () => {
    it('không xoá biến thể cuối cùng', async () => {
        const { service, variantsRepository } = setup([variant('a')]);

        await expect(service.remove('a')).rejects.toThrow('biến thể cuối cùng');
        expect(variantsRepository.softRemove).not.toHaveBeenCalled();
    });

    it('không xoá biến thể đang là thành phần của combo', async () => {
        const { service, variantsRepository } = setup(undefined, { componentOf: ['a'] });

        await expect(service.remove('a')).rejects.toThrow('thành phần của một combo');
        expect(variantsRepository.softRemove).not.toHaveBeenCalled();
    });

    it('xoá biến thể mặc định thì biến thể còn lại lên làm mặc định', async () => {
        const { service, variantsRepository, productsRepository } = setup([
            variant('a', { isDefault: true }),
            variant('b'),
        ]);

        await service.remove('a');

        expect(variantsRepository.save).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'b', isDefault: true }),
        );
        expect(productsRepository.refreshAggregates).toHaveBeenCalledWith(PRODUCT_ID);
    });
});

describe('ProductVariantsService.generateFromOptions', () => {
    const value = (id: string, text: string) => ({ id, value: text });
    const OPTIONS = [
        { id: 'o-cpu', name: 'CPU', values: [value('i5', 'i5'), value('i7', 'i7')] },
        { id: 'o-ram', name: 'RAM', values: [value('16', '16GB'), value('32', '32GB')] },
    ];

    it('chỉ sinh các tổ hợp còn thiếu, SKU không trùng', async () => {
        const existing = variant('a', {
            optionValues: [value('16', '16GB'), value('i5', 'i5')] as never,
        });
        const { service, variantsRepository, optionsRepository } = setup([existing], {
            takenSkus: ['PC-I5-32GB'],
        });
        optionsRepository.findByProductId.mockResolvedValue(OPTIONS);

        await service.generateFromOptions(PRODUCT_ID, { skuPrefix: 'pc', price: 9000 });

        const created = variantsRepository.saveMany.mock.calls[0][0];
        expect(created.map((item) => item.sku)).toEqual([
            'PC-I5-32GB-2',
            'PC-I7-16GB',
            'PC-I7-32GB',
        ]);
        expect(created[0]).toMatchObject({
            name: 'i5 / 32GB',
            price: 9000,
            stock: 0,
            isDefault: false,
        });
    });

    it('đủ tổ hợp rồi thì không lưu thêm gì', async () => {
        const { service, variantsRepository, optionsRepository } = setup([
            variant('a', { optionValues: [value('i5', 'i5')] as never }),
        ]);
        optionsRepository.findByProductId.mockResolvedValue([
            { id: 'o-cpu', name: 'CPU', values: [value('i5', 'i5')] },
        ]);

        await service.generateFromOptions(PRODUCT_ID, { skuPrefix: 'pc', price: 9000 });

        expect(variantsRepository.saveMany).not.toHaveBeenCalled();
    });

    it('combo và sản phẩm chưa khai option thì 400', async () => {
        const bundle = setup(undefined, { productType: ProductType.BUNDLE });
        await expect(
            bundle.service.generateFromOptions(PRODUCT_ID, { skuPrefix: 'pc', price: 1 }),
        ).rejects.toBeInstanceOf(BadRequestException);

        const noOptions = setup();
        await expect(
            noOptions.service.generateFromOptions(PRODUCT_ID, { skuPrefix: 'pc', price: 1 }),
        ).rejects.toThrow('chưa khai option');
    });
});
