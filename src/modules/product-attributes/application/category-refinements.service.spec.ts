import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { ProductAttributesRepository } from '../domain/product-attributes.repository';
import type { AttributeValue } from '../entities/attribute-value.entity';
import type { CategoryRefinement } from '../entities/category-refinement.entity';
import type { ProductAttribute } from '../entities/product-attribute.entity';
import { CategoryRefinementsService } from './category-refinements.service';

const attribute = (id: string, allowMultiple = false) =>
    ({ id, name: id, code: id, allowMultiple, values: [] }) as unknown as ProductAttribute;

const refinement = (categoryId: string, attr: ProductAttribute, position: number) =>
    ({ categoryId, attributeId: attr.id, attribute: attr, position }) as CategoryRefinement;

describe('CategoryRefinementsService', () => {
    const brand = attribute('brand_line');
    const socket = attribute('socket', true);
    const series = attribute('cpu_series');

    let repository: jest.Mocked<ProductAttributesRepository>;
    let replaceProductValues: jest.Mock;
    let service: CategoryRefinementsService;

    beforeEach(() => {
        replaceProductValues = jest.fn();
        repository = {
            findCategoryChain: jest.fn(),
            findRefinements: jest.fn(),
            findProductCategoryId: jest.fn(),
            findProductValueIds: jest.fn().mockResolvedValue([]),
            findValuesByIds: jest.fn(),
            replaceProductValues,
        } as unknown as jest.Mocked<ProductAttributesRepository>;
        service = new CategoryRefinementsService(repository);
    });

    describe('effectiveFor', () => {
        it('bộ lọc của cha đứng trước, trùng thuộc tính thì giữ bản của cha', async () => {
            repository.findCategoryChain.mockResolvedValue([
                { id: 'parts', name: 'PCパーツ' },
                { id: 'cpu', name: 'CPU' },
            ]);
            repository.findRefinements.mockResolvedValue([
                refinement('cpu', series, 0),
                refinement('cpu', socket, 1),
                refinement('parts', brand, 0),
                refinement('parts', socket, 1),
            ]);

            const result = await service.effectiveFor('cpu');

            expect(result.map((r) => r.attribute.id)).toEqual([
                'brand_line',
                'socket',
                'cpu_series',
            ]);
            expect(result[1].inheritedFrom).toEqual({ id: 'parts', name: 'PCパーツ' });
            expect(result[2].inheritedFrom).toBeNull();
        });

        it('danh mục không tồn tại thì 404', async () => {
            repository.findCategoryChain.mockResolvedValue([]);
            await expect(service.effectiveFor('x')).rejects.toBeInstanceOf(NotFoundException);
        });
    });

    describe('setProductValues', () => {
        const value = (id: string, attr: ProductAttribute) =>
            ({ id, attributeId: attr.id, attribute: attr }) as AttributeValue;

        beforeEach(() => repository.findProductCategoryId.mockResolvedValue(null));

        it('chặn hai giá trị cho thuộc tính chỉ cho chọn một', async () => {
            repository.findValuesByIds.mockResolvedValue([
                value('i5', series),
                value('i7', series),
            ]);
            await expect(service.setProductValues('p', ['i5', 'i7'])).rejects.toBeInstanceOf(
                BadRequestException,
            );
            expect(replaceProductValues).not.toHaveBeenCalled();
        });

        it('cho nhiều giá trị với thuộc tính allowMultiple', async () => {
            repository.findValuesByIds.mockResolvedValue([
                value('am4', socket),
                value('am5', socket),
            ]);
            await service.setProductValues('p', ['am4', 'am5']);
            expect(replaceProductValues).toHaveBeenCalledWith('p', ['am4', 'am5']);
        });

        it('value id không tồn tại thì 400', async () => {
            repository.findValuesByIds.mockResolvedValue([value('am4', socket)]);
            await expect(service.setProductValues('p', ['am4', 'ghost'])).rejects.toBeInstanceOf(
                BadRequestException,
            );
        });

        it('sản phẩm không tồn tại thì 404', async () => {
            repository.findProductCategoryId.mockResolvedValue(undefined);
            await expect(service.setProductValues('p', [])).rejects.toBeInstanceOf(
                NotFoundException,
            );
        });
    });
});
