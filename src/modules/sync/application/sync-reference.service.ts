import { Injectable } from '@nestjs/common';
import { BrandsService } from '../../brands/application/brands.service';
import { QueryBrandDto } from '../../brands/dto/query-brand.dto';
import { SortOrder } from '../../../common/dto/pagination-query.dto';
import { CategoriesService } from '../../categories/application/categories.service';
import { CategoryRefinementsService } from '../../product-attributes/application/category-refinements.service';
import { VariantLookupService } from '../../products/application/variant-lookup.service';
import { flattenCategories } from '../domain/sync-product-draft';
import { SyncWriteRepository } from '../domain/sync-write.repository';
import { resolveStockMode } from '../domain/sync.mapper';
import { SyncStockMode } from '../dto/sync-catalog.dto';
import type {
    SyncAttributeDto,
    SyncBrandDto,
    SyncCategoryDto,
    SyncLookupDto,
} from '../dto/sync-reference.dto';

/** Thực tế vài chục hãng; trả một lần để bot khỏi phải lật trang. */
const MAX_BRANDS = 1000;

/** Dữ liệu bot cần tra trước khi ghi: danh mục, hãng, bộ lọc, hàng đã có. */
@Injectable()
export class SyncReferenceService {
    constructor(
        private readonly categoriesService: CategoriesService,
        private readonly brandsService: BrandsService,
        private readonly refinementsService: CategoryRefinementsService,
        private readonly lookupService: VariantLookupService,
        private readonly writeRepository: SyncWriteRepository,
    ) {}

    async listCategories(): Promise<SyncCategoryDto[]> {
        const roots = await this.categoriesService.findTree(true);
        // Con của danh mục đã tắt cũng bị ẩn trên web, nhưng `findTree` đẩy nó lên làm gốc
        return flattenCategories(roots.filter((root) => root.parentId === null));
    }

    async listBrands(): Promise<SyncBrandDto[]> {
        const query = Object.assign(new QueryBrandDto(), {
            isActive: true,
            limit: MAX_BRANDS,
            sortBy: 'name',
            sortOrder: SortOrder.ASC,
        });
        const { items } = await this.brandsService.findAll(query);
        return items.map(({ id, name }) => ({ id, name }));
    }

    async listAttributes(categoryId: string): Promise<SyncAttributeDto[]> {
        const refinements = await this.refinementsService.effectiveFor(categoryId);
        return refinements.map(({ attribute }) => ({
            id: attribute.id,
            code: attribute.code,
            name: attribute.name,
            allowMultiple: attribute.allowMultiple,
            values: attribute.values.map(({ id, value }) => ({ id, value })),
        }));
    }

    async lookup(code: string): Promise<SyncLookupDto> {
        const variant = await this.lookupService.findByCode(code);
        const stockMode = resolveStockMode(variant);
        const isTracked = stockMode === SyncStockMode.TRACKED;
        const reserved = isTracked ? await this.writeRepository.countReserved(variant.id) : null;
        return {
            variantId: variant.id,
            productId: variant.productId,
            sku: variant.sku,
            barcode: variant.barcode,
            productName: variant.product.name,
            variantName: variant.name,
            price: variant.price,
            condition: variant.product.condition,
            productStatus: variant.product.status,
            stockMode,
            onHand: reserved === null ? null : variant.stock + reserved,
            reserved,
            available: isTracked ? variant.stock : null,
        };
    }
}
