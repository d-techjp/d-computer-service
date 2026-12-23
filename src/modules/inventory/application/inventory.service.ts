import { BadRequestException, Injectable } from '@nestjs/common';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import { CategoriesService } from '../../categories/application/categories.service';
import {
    BundleInventoryPolicy,
    ProductVariant,
} from '../../products/entities/product-variant.entity';
import { InventoryRepository, type VariantStockRow } from '../domain/inventory.repository';
import type { CreateInventoryExportDto } from '../dto/create-inventory-export.dto';
import type { CreateInventoryImportDto } from '../dto/create-inventory-import.dto';
import type { QueryInventoryStockDto } from '../dto/query-inventory-stock.dto';
import type { QueryInventoryTransactionDto } from '../dto/query-inventory-transaction.dto';
import { InventoryTransaction } from '../entities/inventory-transaction.entity';
import {
    InventoryReasonCode,
    InventoryReferenceType,
    InventoryTransactionType,
} from '../enums/inventory.enum';

@Injectable()
export class InventoryService {
    constructor(
        private readonly inventoryRepository: InventoryRepository,
        private readonly categoriesService: CategoriesService,
    ) {}

    async getStockOverview(
        query: QueryInventoryStockDto,
    ): Promise<PaginatedResult<VariantStockRow>> {
        const categoryIds = await this.resolveCategoryIds(query);
        const page = await this.inventoryRepository.searchStock(query, { categoryIds });
        return new PaginatedResult(page.items, page.total, query.page, query.limit);
    }

    /**
     * `categoryIds` là danh sách người dùng tick từng ô (cha và con tick riêng) nên khớp
     * đúng id. `categoryId` đơn lẻ thì mở rộng cả nhánh con: chọn "Linh kiện" phải ra
     * cả RAM, SSD.
     */
    private async resolveCategoryIds(query: QueryInventoryStockDto): Promise<string[] | undefined> {
        if (query.categoryIds?.length) return query.categoryIds;
        if (query.categoryId) return this.categoriesService.collectSubtreeIds(query.categoryId);
        return undefined;
    }

    async getTransactions(
        query: QueryInventoryTransactionDto,
    ): Promise<PaginatedResult<InventoryTransaction>> {
        const page = await this.inventoryRepository.searchTransactions(query);
        return new PaginatedResult(page.items, page.total, query.page, query.limit);
    }

    /** Nhập kho thủ công (hàng mới, khách trả hàng, điều chỉnh sau kiểm kê...). */
    importStock(
        dto: CreateInventoryImportDto,
        performedById: string,
    ): Promise<InventoryTransaction> {
        return this.inventoryRepository.runTransaction(async (uow) => {
            const variant = await uow.lockVariant(dto.variantId);
            this.assertAdjustable(variant);

            const stockBefore = variant.stock;
            variant.stock += dto.quantity;
            await uow.saveVariant(variant);

            const transaction = await uow.recordMovement({
                variantId: variant.id,
                type: InventoryTransactionType.IN,
                reasonCode: dto.reasonCode,
                quantity: dto.quantity,
                stockBefore,
                stockAfter: variant.stock,
                referenceType: InventoryReferenceType.MANUAL,
                performedById,
                note: dto.note ?? null,
            });

            await uow.refreshProductAggregates(variant.productId);
            return transaction;
        });
    }

    /**
     * Xuất kho thủ công (hàng lỗi, thất thoát, điều chỉnh...). KHÔNG phải hàm
     * dùng khi bán hàng — `orders` tự khoá/trừ kho và ghi sổ trong transaction
     * đặt đơn của chính nó; hàm này dành cho luồng bán hàng khác ngoài `orders`
     * (nếu có sau này) hoặc xuất kho không gắn với đơn hàng nào.
     */
    exportStock(
        dto: CreateInventoryExportDto,
        performedById: string,
    ): Promise<InventoryTransaction> {
        return this.inventoryRepository.runTransaction(async (uow) => {
            const variant = await uow.lockVariant(dto.variantId);
            this.assertAdjustable(variant);

            if (variant.stock < dto.quantity) {
                throw new BadRequestException(
                    `Tồn kho không đủ: hiện có ${variant.stock}, yêu cầu xuất ${dto.quantity}`,
                );
            }

            const stockBefore = variant.stock;
            variant.stock -= dto.quantity;
            await uow.saveVariant(variant);

            const transaction = await uow.recordMovement({
                variantId: variant.id,
                type: InventoryTransactionType.OUT,
                reasonCode: dto.reasonCode,
                quantity: dto.quantity,
                stockBefore,
                stockAfter: variant.stock,
                referenceType: InventoryReferenceType.MANUAL,
                performedById,
                note: dto.note ?? null,
            });

            await uow.refreshProductAggregates(variant.productId);
            return transaction;
        });
    }

    /**
     * Điều chỉnh tồn kho theo số chênh (kiểm kê): `delta` dương là cộng, âm là trừ.
     *
     * Khoá dòng biến thể rồi mới đọc tồn kho: một đơn hàng chen vào giữa lúc admin
     * đang sửa không bị ghi đè mất (đọc 5, đơn trừ còn 4, cộng 10 phải ra 14 chứ
     * không phải 15). Dòng sổ kho ghi cùng transaction nên không lệch với tồn thật.
     */
    adjustStock(
        variantId: string,
        delta: number,
        actor: { performedById: string | null; note: string | null },
    ): Promise<InventoryTransaction> {
        return this.inventoryRepository.runTransaction(async (uow) => {
            const variant = await uow.lockVariant(variantId);
            this.assertAdjustable(variant);

            const stockBefore = variant.stock;
            if (stockBefore + delta < 0) {
                throw new BadRequestException(
                    `Tồn kho không đủ: hiện có ${stockBefore}, yêu cầu giảm ${Math.abs(delta)}`,
                );
            }
            variant.stock = stockBefore + delta;
            await uow.saveVariant(variant);

            const transaction = await uow.recordMovement({
                variantId: variant.id,
                type: delta > 0 ? InventoryTransactionType.IN : InventoryTransactionType.OUT,
                reasonCode: InventoryReasonCode.STOCKTAKE_ADJUSTMENT,
                quantity: Math.abs(delta),
                stockBefore,
                stockAfter: variant.stock,
                referenceType: InventoryReferenceType.MANUAL,
                ...actor,
            });

            await uow.refreshProductAggregates(variant.productId);
            return transaction;
        });
    }

    private assertAdjustable(variant: ProductVariant): void {
        if (!variant.trackInventory) {
            throw new BadRequestException(
                `Biến thể "${variant.sku}" không theo dõi tồn kho (trackInventory = false)`,
            );
        }
        if (variant.bundleInventoryPolicy === BundleInventoryPolicy.DERIVED_FROM_COMPONENTS) {
            throw new BadRequestException(
                'Tồn kho combo derived_from_components suy ra từ thành phần — ' +
                    'điều chỉnh kho của thành phần thay vì combo',
            );
        }
    }
}
