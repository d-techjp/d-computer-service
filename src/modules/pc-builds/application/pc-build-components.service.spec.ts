import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { ProductVariant } from '../../products/entities/product-variant.entity';
import { ProductStatus, ProductType } from '../../products/entities/product.entity';
import type { PcBuildsRepository } from '../domain/pc-builds.repository';
import type { PcBuildItem } from '../entities/pc-build-item.entity';
import { PcBuildSlot } from '../enums/pc-build-slot.enum';
import { PcBuildComponentsService } from './pc-build-components.service';

interface VariantSeed {
    id: string;
    sku?: string;
    price?: number;
    stock?: number;
    trackInventory?: boolean;
    categoryCode?: string | null;
    parentCode?: string | null;
    productType?: ProductType;
    name?: string;
}

function variant(seed: VariantSeed): ProductVariant {
    return {
        id: seed.id,
        sku: seed.sku ?? seed.id.toUpperCase(),
        name: seed.name ?? `Product ${seed.id}`,
        price: seed.price ?? 10000,
        stock: seed.stock ?? 5,
        trackInventory: seed.trackInventory ?? true,
        isActive: true,
        thumbnail: null,
        product: {
            name: `Product ${seed.id}`,
            productType: seed.productType ?? ProductType.STANDARD,
            status: ProductStatus.ACTIVE,
            thumbnail: null,
            category: {
                skuCode: seed.categoryCode ?? null,
                parent: seed.parentCode ? { skuCode: seed.parentCode } : null,
            },
        },
    } as unknown as ProductVariant;
}

describe('PcBuildComponentsService', () => {
    let variants: ProductVariant[];
    let service: PcBuildComponentsService;

    beforeEach(() => {
        variants = [];
        const repository = {
            findComponentVariants: jest.fn((ids: string[]) =>
                Promise.resolve(variants.filter((item) => ids.includes(item.id))),
            ),
            findComponentByCode: jest.fn((code: string) =>
                Promise.resolve(variants.find((item) => item.sku === code) ?? null),
            ),
        } as unknown as PcBuildsRepository;
        service = new PcBuildComponentsService(repository);
    });

    describe('resolveItems', () => {
        it('suy ra nhóm từ danh mục (hoặc danh mục cha) và sắp theo thứ tự nhóm', async () => {
            variants = [
                variant({ id: 'case', categoryCode: 'CASE' }),
                variant({ id: 'cpu', categoryCode: 'CPU', price: 20000 }),
                // Sản phẩm nằm ở danh mục con của "メモリ" vẫn vào nhóm RAM
                variant({ id: 'ram', categoryCode: null, parentCode: 'RAM' }),
            ];
            const items = await service.resolveItems([
                { variantId: 'case', quantity: 1 },
                { variantId: 'ram', quantity: 2 },
                { variantId: 'cpu', quantity: 1 },
            ]);

            expect(items.map((item) => [item.slot, item.position])).toEqual([
                [PcBuildSlot.CPU, 0],
                [PcBuildSlot.RAM, 1],
                [PcBuildSlot.CASE, 2],
            ]);
            expect(items[0]).toMatchObject({ unitPrice: 20000, sku: 'CPU', quantity: 1 });
            expect(items[1].quantity).toBe(2);
        });

        it('bỏ tên biến thể khi trùng tên sản phẩm', async () => {
            variants = [variant({ id: 'cpu', categoryCode: 'CPU', name: 'Product cpu' })];
            const [item] = await service.resolveItems([{ variantId: 'cpu', quantity: 1 }]);
            expect(item.variantName).toBe('');
        });

        it('từ chối linh kiện chọn trùng', async () => {
            variants = [variant({ id: 'cpu', categoryCode: 'CPU' })];
            await expect(
                service.resolveItems([
                    { variantId: 'cpu', quantity: 1 },
                    { variantId: 'cpu', quantity: 1 },
                ]),
            ).rejects.toThrow(BadRequestException);
        });

        it('từ chối biến thể không tồn tại, combo/dịch vụ, và sản phẩm ngoài 9 nhóm', async () => {
            variants = [
                variant({ id: 'bundle', categoryCode: 'CPU', productType: ProductType.BUNDLE }),
                variant({ id: 'mouse', categoryCode: 'MOU', parentCode: 'ACC' }),
            ];
            for (const id of ['missing', 'bundle', 'mouse']) {
                await expect(
                    service.resolveItems([{ variantId: id, quantity: 1 }]),
                ).rejects.toThrow(BadRequestException);
            }
        });
    });

    describe('lookup', () => {
        it('trả nhóm đã suy ra cùng giá/tồn hiện tại', async () => {
            variants = [
                variant({ id: 'gpu', sku: 'VGA-AMD-0001', categoryCode: 'VGA', price: 40000 }),
            ];
            await expect(service.lookup('VGA-AMD-0001')).resolves.toMatchObject({
                variantId: 'gpu',
                slot: PcBuildSlot.GPU,
                price: 40000,
                sellable: true,
            });
        });

        it('404 khi không có mã, 400 khi ngoài 9 nhóm', async () => {
            variants = [variant({ id: 'mouse', sku: 'MOU-LOG-0001', categoryCode: 'MOU' })];
            await expect(service.lookup('NOPE')).rejects.toThrow(NotFoundException);
            await expect(service.lookup('MOU-LOG-0001')).rejects.toThrow(BadRequestException);
        });
    });

    describe('withLiveState', () => {
        const saved = (seed: Partial<PcBuildItem>) =>
            ({ variantId: 'cpu', unitPrice: 20000, quantity: 1, ...seed }) as PcBuildItem;

        it('cảnh báo thiếu tồn khi stock < số lượng, chỉ với hàng có quản kho', async () => {
            variants = [
                variant({ id: 'cpu', categoryCode: 'CPU', price: 20000, stock: 1 }),
                variant({ id: 'os', categoryCode: 'CPU', stock: 0, trackInventory: false }),
            ];
            const [cpu, os] = await service.withLiveState([
                saved({ quantity: 2 }),
                saved({ variantId: 'os', unitPrice: 10000 }),
            ]);
            expect(cpu.shortage).toBe(true);
            expect(os.shortage).toBe(false);
        });

        it('báo đổi giá khi giá hiện tại khác snapshot', async () => {
            variants = [variant({ id: 'cpu', categoryCode: 'CPU', price: 21000 })];
            const [item] = await service.withLiveState([saved({})]);
            expect(item.priceChanged).toBe(true);
            expect(item.live?.price).toBe(21000);
        });

        it('biến thể đã xoá → live null, không cảnh báo', async () => {
            const [item] = await service.withLiveState([saved({ variantId: null })]);
            expect(item).toMatchObject({ live: null, priceChanged: false, shortage: false });
        });
    });
});
