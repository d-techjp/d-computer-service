import { HttpStatus } from '@nestjs/common';
import {
    InventoryReasonCode,
    InventoryTransactionType,
} from '../../inventory/enums/inventory.enum';
import {
    type CreateSyncMovementDto,
    SyncMovementReason,
    SyncMovementType,
} from '../dto/sync-movement.dto';
import { planStockChange } from './sync-movement';

/** Còn bán được 10, đang giữ 2 cho đơn chưa giao -> tồn thực 12. */
const LEVEL = { available: 10, reserved: 2 };

const plan = (data: Partial<CreateSyncMovementDto>) =>
    planStockChange({ variantId: 'v', ...data } as CreateSyncMovementDto, LEVEL);

const stocktake = (countedOnHand: number, expectedOnHand = 12) =>
    plan({ type: SyncMovementType.STOCKTAKE, countedOnHand, expectedOnHand });

const statusOf = (run: () => unknown): number | undefined => {
    try {
        run();
    } catch (error) {
        return (error as { getStatus: () => number }).getStatus();
    }
    return undefined;
};

describe('planStockChange', () => {
    it('nhập kho cộng vào số còn bán được', () => {
        expect(
            plan({ type: SyncMovementType.IN, reason: SyncMovementReason.PURCHASE, quantity: 5 }),
        ).toEqual({
            type: InventoryTransactionType.IN,
            reasonCode: InventoryReasonCode.PURCHASE,
            quantity: 5,
            stockAfter: 15,
        });
    });

    it('không cho xuất vào phần đang giữ cho đơn', () => {
        const out = (quantity: number) =>
            plan({ type: SyncMovementType.OUT, reason: SyncMovementReason.DAMAGED, quantity });
        expect(out(10)).toMatchObject({ type: InventoryTransactionType.OUT, stockAfter: 0 });
        expect(statusOf(() => out(11))).toBe(HttpStatus.BAD_REQUEST);
    });

    it.each([
        [SyncMovementType.IN, SyncMovementReason.DAMAGED],
        [SyncMovementType.OUT, SyncMovementReason.PURCHASE],
        [SyncMovementType.IN, undefined],
    ])('từ chối lý do sai chiều: %s / %s', (type, reason) => {
        expect(statusOf(() => plan({ type, reason, quantity: 1 }))).toBe(HttpStatus.BAD_REQUEST);
    });

    it('kiểm kê so với tồn thực, gồm cả hàng đang giữ', () => {
        expect(stocktake(11)).toEqual({
            type: InventoryTransactionType.OUT,
            reasonCode: InventoryReasonCode.STOCKTAKE_ADJUSTMENT,
            quantity: 1,
            stockAfter: 9,
        });
        expect(stocktake(15)).toMatchObject({ type: InventoryTransactionType.IN, stockAfter: 13 });
        expect(stocktake(12)).toBeNull();
    });

    it('kiểm kê: tồn web đã đổi thì 409, đếm ít hơn số đang giữ thì 400', () => {
        expect(statusOf(() => stocktake(11, 13))).toBe(HttpStatus.CONFLICT);
        expect(statusOf(() => stocktake(1))).toBe(HttpStatus.BAD_REQUEST);
    });
});
