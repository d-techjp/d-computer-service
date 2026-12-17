import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
    IsEnum,
    IsInt,
    IsOptional,
    IsString,
    IsUUID,
    Max,
    MaxLength,
    Min,
    ValidateIf,
} from 'class-validator';
import { toTrimmed } from '../../../common/transformers/transform.helpers';
import { SYNC_MAX_QUANTITY } from './create-sync-product.dto';
import { SyncStockDto } from './sync-reference.dto';

export enum SyncMovementType {
    IN = 'in',
    OUT = 'out',
    /** Kiểm kê: gửi số đếm được, web tự tính phần chênh lệch. */
    STOCKTAKE = 'stocktake',
}

export enum SyncMovementReason {
    PURCHASE = 'purchase',
    RETURN_FROM_CUSTOMER = 'return_from_customer',
    DAMAGED = 'damaged',
    LOST = 'lost',
    OTHER = 'other',
}

const isStocktake = (dto: CreateSyncMovementDto): boolean =>
    dto.type === SyncMovementType.STOCKTAKE;

export class CreateSyncMovementDto {
    @ApiProperty({ format: 'uuid' })
    @IsUUID()
    variantId: string;

    @ApiProperty({ enum: SyncMovementType })
    @IsEnum(SyncMovementType)
    type: SyncMovementType;

    @ApiPropertyOptional({
        enum: SyncMovementReason,
        description:
            'Bắt buộc với `in` (purchase, return_from_customer, other) và `out` (damaged, lost, other)',
    })
    @ValidateIf((dto: CreateSyncMovementDto) => !isStocktake(dto))
    @IsEnum(SyncMovementReason)
    reason?: SyncMovementReason;

    @ApiPropertyOptional({ example: 5, minimum: 1, description: 'Bắt buộc với `in` và `out`' })
    @ValidateIf((dto: CreateSyncMovementDto) => !isStocktake(dto))
    @IsInt()
    @Min(1)
    @Max(SYNC_MAX_QUANTITY)
    quantity?: number;

    @ApiPropertyOptional({
        example: 12,
        minimum: 0,
        description: 'Bắt buộc với `stocktake`: số đếm được ở shop, gồm cả hàng đang giữ cho đơn',
    })
    @ValidateIf(isStocktake)
    @IsInt()
    @Min(0)
    @Max(SYNC_MAX_QUANTITY)
    countedOnHand?: number;

    @ApiPropertyOptional({
        example: 13,
        minimum: 0,
        description:
            'Bắt buộc với `stocktake`: `onHand` app đọc được lúc bắt đầu đếm. Web đã khác số này ' +
            '(vừa bán / giao hàng) thì trả 409 để đếm lại',
    })
    @ValidateIf(isStocktake)
    @IsInt()
    @Min(0)
    expectedOnHand?: number;

    @ApiPropertyOptional({ maxLength: 500 })
    @Transform(toTrimmed)
    @IsString()
    @MaxLength(500)
    @IsOptional()
    note?: string;
}

/** Tồn ngay sau lệnh này. */
export class SyncMovementResultDto extends SyncStockDto {
    @ApiProperty({ format: 'uuid' })
    variantId: string;

    @ApiProperty({ example: 'MEM-SAMS-0001' })
    sku: string;

    @ApiProperty({ example: -1, description: 'Số đã cộng / trừ; 0 khi kiểm kê khớp' })
    change: number;
}
