import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, QueryFailedError, Repository } from 'typeorm';
import {
    InventoryReasonCode,
    InventoryReferenceType,
    InventoryTransactionType,
} from '../../inventory/enums/inventory.enum';
import { recordInventoryMovement } from '../../inventory/infrastructure/record-inventory-movement';
import { ProductAttributeAssignment } from '../../product-attributes/entities/product-attribute-assignment.entity';
import { ProductDescription } from '../../products/entities/product-description.entity';
import { ProductVariant } from '../../products/entities/product-variant.entity';
import { Product, ProductStatus } from '../../products/entities/product.entity';
import { refreshProductAggregates } from '../../products/infrastructure/product-aggregates';
import { ON_SHELF_RESERVED_STATUSES } from '../domain/sync-feed.repository';
import type { StockChange } from '../domain/sync-movement';
import {
    type CodeOwner,
    type NewSyncProduct,
    SyncWriteRepository,
    type SyncWriteRequest,
    type SyncWriteUnitOfWork,
} from '../domain/sync-write.repository';
import { SyncWrite } from '../entities/sync-write.entity';
import { RESERVED_QUANTITY_SQL } from './sync-feed.sql';

const PG_UNIQUE_VIOLATION = '23505';

@Injectable()
export class TypeOrmSyncWriteRepository extends SyncWriteRepository {
    constructor(@InjectRepository(SyncWrite) private readonly writes: Repository<SyncWrite>) {
        super();
    }

    findWrite(apiKeyId: string, idempotencyKey: string): Promise<SyncWrite | null> {
        return this.writes.findOne({ where: { apiKeyId, idempotencyKey } });
    }

    runOnce(
        request: SyncWriteRequest,
        work: (uow: SyncWriteUnitOfWork) => Promise<object>,
    ): Promise<SyncWrite> {
        return this.writes.manager.transaction(async (manager) => {
            // Chèn TRƯỚC khi làm: unique index bắt lệnh trùng mã đang chạy song song phải đợi
            const inserted = await manager
                .createQueryBuilder()
                .insert()
                .into(SyncWrite)
                .values(request)
                .orIgnore()
                .returning('id')
                .execute();
            const [claimed] = inserted.raw as { id: string }[];
            const { apiKeyId, idempotencyKey } = request;
            if (claimed) {
                const response = await work(this.buildUnitOfWork(manager, claimed.id));
                await manager.update(SyncWrite, { id: claimed.id }, { response });
            }
            return manager.findOneByOrFail(SyncWrite, { apiKeyId, idempotencyKey });
        });
    }

    async findCodeOwners(sku?: string, barcode?: string): Promise<CodeOwner[]> {
        if (!sku && !barcode) return [];
        const variants = await this.writes.manager
            .createQueryBuilder(ProductVariant, 'variant')
            .withDeleted()
            .innerJoinAndSelect('variant.product', 'product')
            .where('variant.deletedAt IS NULL')
            .andWhere('(variant.sku = :sku OR variant.barcode = :barcode)', {
                sku: sku ?? null,
                barcode: barcode ?? null,
            })
            .getMany();
        return variants.map((variant) => ({
            sku: variant.sku,
            barcode: variant.barcode,
            isProductDeleted: variant.product.deletedAt !== null,
        }));
    }

    countReserved(variantId: string): Promise<number> {
        return this.queryReserved(this.writes.manager, variantId);
    }

    isUniqueViolation(error: unknown): boolean {
        return (
            error instanceof QueryFailedError &&
            (error as QueryFailedError & { code?: string }).code === PG_UNIQUE_VIOLATION
        );
    }

    private buildUnitOfWork(manager: EntityManager, writeId: string): SyncWriteUnitOfWork {
        return {
            lockVariant: (variantId) => this.lockVariant(manager, variantId),
            countReserved: (variantId) => this.queryReserved(manager, variantId),
            changeStock: (variant, change, note) =>
                this.changeStock(manager, writeId, variant, change, note),
            insertDraftProduct: (data) => this.insertDraftProduct(manager, writeId, data),
        };
    }

    private async queryReserved(manager: EntityManager, variantId: string): Promise<number> {
        const [row] = await manager.query<{ reserved: string }[]>(RESERVED_QUANTITY_SQL, [
            ON_SHELF_RESERVED_STATUSES,
            variantId,
        ]);
        return Number(row.reserved);
    }

    private async lockVariant(manager: EntityManager, variantId: string): Promise<ProductVariant> {
        const variant = await manager
            .createQueryBuilder(ProductVariant, 'variant')
            .innerJoin('variant.product', 'product', 'product.deletedAt IS NULL')
            // Chỉ khoá biến thể: khoá cả sản phẩm sẽ ngược thứ tự khoá của luồng đặt đơn
            .setLock('pessimistic_write', undefined, ['variant'])
            .where('variant.id = :variantId', { variantId })
            .getOne();
        if (!variant) throw new NotFoundException(`Không tìm thấy biến thể ${variantId}`);
        return variant;
    }

    private async changeStock(
        manager: EntityManager,
        writeId: string,
        variant: ProductVariant,
        { stockAfter, ...movement }: StockChange,
        note: string | null,
    ): Promise<void> {
        await manager.update(ProductVariant, { id: variant.id }, { stock: stockAfter });
        await recordInventoryMovement(manager, {
            ...movement,
            variantId: variant.id,
            stockBefore: variant.stock,
            stockAfter,
            referenceType: InventoryReferenceType.API,
            referenceId: writeId,
            note,
        });
        await refreshProductAggregates(manager, variant.productId);
    }

    private async insertDraftProduct(
        manager: EntityManager,
        writeId: string,
        { product, variant, descriptionHtml, attributeValueIds }: NewSyncProduct,
    ): Promise<{ productId: string; variantId: string }> {
        const saved = await manager.save(
            manager.create(Product, {
                ...product,
                status: ProductStatus.DRAFT,
                variants: [{ ...variant, name: product.name, isDefault: true }],
            }),
        );
        const productId = saved.id;
        const variantId = saved.variants[0].id;

        if (descriptionHtml) {
            await manager.insert(ProductDescription, { productId, content: descriptionHtml });
        }
        if (attributeValueIds.length > 0) {
            await manager.insert(
                ProductAttributeAssignment,
                attributeValueIds.map((attributeValueId) => ({ productId, attributeValueId })),
            );
        }
        if (variant.stock > 0) {
            await recordInventoryMovement(manager, {
                variantId,
                type: InventoryTransactionType.IN,
                reasonCode: InventoryReasonCode.PURCHASE,
                quantity: variant.stock,
                stockBefore: 0,
                stockAfter: variant.stock,
                referenceType: InventoryReferenceType.API,
                referenceId: writeId,
            });
        }
        await refreshProductAggregates(manager, productId);
        return { productId, variantId };
    }
}
