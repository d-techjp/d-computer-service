import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Order } from '../../orders/entities/order.entity';
import { PosTerminalService } from '../../payments/application/pos-terminal.service';
import { PcBuildsRepository } from '../domain/pc-builds.repository';
import type { CreatePcBuildOrderDto } from '../dto/create-pc-build-order.dto';
import type { PcBuild } from '../entities/pc-build.entity';
import { computePcBuildTotals } from './pc-build-pricing';

const ORDER_NOTE_MAX_LENGTH = 500;

/**
 * Tạo đơn tại quầy từ một cấu hình Build PC (DT-6).
 *
 * Đi qua đúng luồng POS (`PosTerminalService.createOrder`) để dùng chung cách gắn
 * khách theo SĐT, kiểm tra/trừ kho dưới khoá và máy POS — Build PC không tự viết
 * lại nghiệp vụ đơn. Linh kiện, khách và phí lắp ráp đọc từ cấu hình ở server.
 *
 * Một cấu hình lên được nhiều đơn (bán lại cùng cấu hình); đơn nhớ cấu hình qua
 * `pcBuildId`. Chống bấm đúp là việc của FE (khoá nút khi đang gửi).
 */
@Injectable()
export class PcBuildOrderService {
    constructor(
        private readonly repository: PcBuildsRepository,
        private readonly pos: PosTerminalService,
    ) {}

    async createOrder(id: string, dto: CreatePcBuildOrderDto, userId: string): Promise<Order> {
        const build = await this.repository.findById(id);
        if (!build) throw new NotFoundException('Không tìm thấy cấu hình Build PC');
        this.assertOrderable(build);

        const order = await this.pos.createOrder(
            {
                customerId: build.customerId ?? undefined,
                customerName: build.customerName || undefined,
                customerPhone: build.customerPhone || undefined,
                customerAddress: build.customerAddress || undefined,
                customerEmail: dto.customerEmail,
                items: (build.items ?? []).map((item) => ({
                    variantId: item.variantId as string,
                    quantity: item.quantity,
                })),
                paymentMethod: dto.paymentMethod,
                discount: dto.discount,
                note: orderNoteOf(build, dto.note),
                salesStaffId: dto.salesStaffId,
                source: dto.source,
            },
            userId,
            { assemblyFee: build.assemblyFee, pcBuildId: build.id },
        );

        await this.syncPrices(build, order, userId);
        return order;
    }

    private assertOrderable(build: PcBuild): void {
        const items = build.items ?? [];
        if (items.length === 0) {
            throw new BadRequestException('Cấu hình chưa có linh kiện nào');
        }
        const removed = items.filter((item) => !item.variantId).map((item) => item.sku);
        if (removed.length > 0) {
            throw new BadRequestException(
                `Linh kiện đã bị xoá (${removed.join(', ')}) — thay linh kiện rồi tạo đơn lại`,
            );
        }
    }

    /**
     * Cập nhật đơn giá snapshot theo giá đơn vừa chốt, để 請求書 in lại từ cấu
     * hình khớp đúng số tiền của đơn mới nhất.
     */
    private async syncPrices(build: PcBuild, order: Order, userId: string): Promise<void> {
        const items = syncSnapshotPrices(build.items ?? [], order.items ?? []);
        const totals = computePcBuildTotals(items, build.assemblyFee);
        const { items: _items, ...parent } = build;
        await this.repository.saveWithItems(
            {
                ...parent,
                partsTotal: totals.partsTotal,
                total: totals.total,
                updatedById: userId,
            } as PcBuild,
            items,
        );
    }
}

/** Mã cấu hình đứng đầu ghi chú để từ trang đơn tra ngược về được */
export function orderNoteOf(build: Pick<PcBuild, 'code' | 'name'>, note?: string): string {
    return [`Build PC ${build.code} — ${build.name}`, note]
        .filter(Boolean)
        .join('\n')
        .slice(0, ORDER_NOTE_MAX_LENGTH);
}

/**
 * Đơn giá của dòng cấu hình lấy theo dòng cha của đơn cùng biến thể (đơn tính
 * giá hiện tại dưới khoá). Dòng con của combo (`parentItemId`) không mang giá.
 */
export function syncSnapshotPrices<T extends { variantId: string | null; unitPrice: number }>(
    buildItems: T[],
    orderItems: Pick<Order['items'][number], 'variantId' | 'unitPrice' | 'parentItemId'>[],
): T[] {
    const priceByVariant = new Map(
        orderItems
            .filter((item) => !item.parentItemId && item.variantId)
            .map((item) => [item.variantId as string, item.unitPrice]),
    );
    return buildItems.map((item) => ({
        ...item,
        unitPrice: (item.variantId && priceByVariant.get(item.variantId)) ?? item.unitPrice,
    }));
}
