import type { CategoriesService } from '../../categories/application/categories.service';
import type { InventoryRepository } from '../domain/inventory.repository';
import { QueryInventoryStockDto } from '../dto/query-inventory-stock.dto';
import { InventoryService } from './inventory.service';

describe('InventoryService.getStockOverview', () => {
    const searchStock = jest.fn().mockResolvedValue({ items: [], total: 0 });
    const collectSubtreeIds = jest.fn();
    const service = new InventoryService(
        { searchStock } as unknown as InventoryRepository,
        { collectSubtreeIds } as unknown as CategoriesService,
    );

    beforeEach(() => jest.clearAllMocks());

    it('mở rộng categoryId thành cả nhánh con trước khi truy vấn', async () => {
        collectSubtreeIds.mockResolvedValue(['parent', 'child-1', 'child-2']);
        const query = Object.assign(new QueryInventoryStockDto(), { categoryId: 'parent' });

        await service.getStockOverview(query);

        expect(collectSubtreeIds).toHaveBeenCalledWith('parent');
        expect(searchStock).toHaveBeenCalledWith(query, {
            categoryIds: ['parent', 'child-1', 'child-2'],
        });
    });

    it('categoryIds được dùng nguyên vẹn, không mở rộng nhánh con', async () => {
        const query = Object.assign(new QueryInventoryStockDto(), {
            categoryId: 'parent',
            categoryIds: ['a', 'b'],
        });

        await service.getStockOverview(query);

        expect(collectSubtreeIds).not.toHaveBeenCalled();
        expect(searchStock).toHaveBeenCalledWith(query, { categoryIds: ['a', 'b'] });
    });

    it('không lọc danh mục khi không truyền categoryId', async () => {
        const query = new QueryInventoryStockDto();

        await service.getStockOverview(query);

        expect(collectSubtreeIds).not.toHaveBeenCalled();
        expect(searchStock).toHaveBeenCalledWith(query, { categoryIds: undefined });
    });
});
