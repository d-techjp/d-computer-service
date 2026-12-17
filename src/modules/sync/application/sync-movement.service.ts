import { BadRequestException, Injectable } from '@nestjs/common';
import { ProductBundlesService } from '../../products/application/product-bundles.service';
import { planStockChange } from '../domain/sync-movement';
import type { SyncWriteUnitOfWork } from '../domain/sync-write.repository';
import { resolveStockMode } from '../domain/sync.mapper';
import { SyncStockMode } from '../dto/sync-catalog.dto';
import type { CreateSyncMovementDto, SyncMovementResultDto } from '../dto/sync-movement.dto';
import { type SyncCaller, SyncWriteExecutor } from './sync-write-executor';

/** Nhập / xuất / kiểm kê từ máy shop. Hàng bán theo đơn web thì `orders` đã tự trừ kho. */
@Injectable()
export class SyncMovementService {
    constructor(
        private readonly executor: SyncWriteExecutor,
        private readonly bundlesService: ProductBundlesService,
    ) {}

    async create(dto: CreateSyncMovementDto, caller: SyncCaller): Promise<SyncMovementResultDto> {
        const result = await this.executor.execute(caller, dto, () =>
            Promise.resolve((uow: SyncWriteUnitOfWork) => this.apply(uow, dto)),
        );
        // Combo tính tồn từ linh kiện; chạy cả khi gửi lại, phòng lần trước đứt giữa chừng
        await this.bundlesService.refreshBundlesContaining([dto.variantId]);
        return result;
    }

    private async apply(
        uow: SyncWriteUnitOfWork,
        dto: CreateSyncMovementDto,
    ): Promise<SyncMovementResultDto> {
        const variant = await uow.lockVariant(dto.variantId);
        if (resolveStockMode(variant) !== SyncStockMode.TRACKED) {
            throw new BadRequestException(
                `"${variant.sku}" không có tồn kho riêng (combo hoặc hàng không đếm tồn)`,
            );
        }

        const reserved = await uow.countReserved(variant.id);
        const before = variant.stock;
        const change = planStockChange(dto, { available: before, reserved });
        if (change) await uow.changeStock(variant, change, dto.note ?? null);

        const available = change?.stockAfter ?? before;
        return {
            variantId: variant.id,
            sku: variant.sku,
            change: available - before,
            onHand: available + reserved,
            reserved,
            available,
        };
    }
}
