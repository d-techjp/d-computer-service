import { BadRequestException, ConflictException } from '@nestjs/common';
import {
    InventoryReasonCode,
    InventoryTransactionType,
} from '../../inventory/enums/inventory.enum';
import {
    type CreateSyncMovementDto,
    SyncMovementReason,
    SyncMovementType,
} from '../dto/sync-movement.dto';

export interface StockLevel {
    /** Số còn bán được (`ProductVariant.stock`). */
    available: number;
    reserved: number;
}

export interface StockChange {
    type: InventoryTransactionType;
    reasonCode: InventoryReasonCode;
    /** Luôn dương. */
    quantity: number;
    stockAfter: number;
}

const IN_REASONS: Partial<Record<SyncMovementReason, InventoryReasonCode>> = {
    [SyncMovementReason.PURCHASE]: InventoryReasonCode.PURCHASE,
    [SyncMovementReason.RETURN_FROM_CUSTOMER]: InventoryReasonCode.RETURN_FROM_CUSTOMER,
    [SyncMovementReason.OTHER]: InventoryReasonCode.OTHER,
};

const OUT_REASONS: Partial<Record<SyncMovementReason, InventoryReasonCode>> = {
    [SyncMovementReason.DAMAGED]: InventoryReasonCode.DAMAGED,
    [SyncMovementReason.LOST]: InventoryReasonCode.LOST,
    [SyncMovementReason.OTHER]: InventoryReasonCode.OTHER,
};

const planInOrOut = (dto: CreateSyncMovementDto, level: StockLevel): StockChange => {
    const isIn = dto.type === SyncMovementType.IN;
    const reasons = isIn ? IN_REASONS : OUT_REASONS;
    const reasonCode = dto.reason && reasons[dto.reason];
    const quantity = dto.quantity ?? 0;
    if (!reasonCode) {
        throw new BadRequestException(
            `Với type = ${dto.type}, reason phải là một trong: ${Object.keys(reasons).join(', ')}`,
        );
    }
    if (!isIn && quantity > level.available) {
        throw new BadRequestException(
            `Tồn kho không đủ: còn bán được ${level.available}, đang giữ cho đơn ` +
                `${level.reserved}, yêu cầu xuất ${quantity}`,
        );
    }
    return {
        type: isIn ? InventoryTransactionType.IN : InventoryTransactionType.OUT,
        reasonCode,
        quantity,
        stockAfter: level.available + (isIn ? quantity : -quantity),
    };
};

/**
 * Người đếm thấy TỒN THỰC, gồm cả hàng đã có đơn nhưng chưa giao, còn cột `stock` chỉ
 * là số còn bán được. Đơn mới trên web lúc đang đếm không làm đổi tồn thực nên không
 * bị báo lệch; hàng rời shop thì có.
 */
const planStocktake = (dto: CreateSyncMovementDto, level: StockLevel): StockChange | null => {
    const onHand = level.available + level.reserved;
    if (dto.expectedOnHand !== onHand) {
        throw new ConflictException(
            `Tồn trên web đã đổi: hiện là ${onHand}, app gửi ${dto.expectedOnHand}. ` +
                'Đọc lại tồn rồi đếm lại',
        );
    }
    const counted = dto.countedOnHand ?? 0;
    if (counted < level.reserved) {
        throw new BadRequestException(
            `Đếm được ${counted} nhưng đang có ${level.reserved} cái giữ cho đơn chưa giao — ` +
                'nhân viên cần xử lý đơn trước',
        );
    }
    const delta = counted - onHand;
    if (delta === 0) return null;
    return {
        type: delta > 0 ? InventoryTransactionType.IN : InventoryTransactionType.OUT,
        reasonCode: InventoryReasonCode.STOCKTAKE_ADJUSTMENT,
        quantity: Math.abs(delta),
        stockAfter: level.available + delta,
    };
};

/** Tính thay đổi kho từ một lệnh; null = kiểm kê khớp, không có gì để ghi sổ. */
export const planStockChange = (
    dto: CreateSyncMovementDto,
    level: StockLevel,
): StockChange | null =>
    dto.type === SyncMovementType.STOCKTAKE ? planStocktake(dto, level) : planInOrOut(dto, level);
