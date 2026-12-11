import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { OrderSource, OrderStatus, PaymentStatus, STAFF_ORDER_SOURCES } from '../enums/order.enum';

export class UpdateOrderStatusDto {
    @ApiProperty({ enum: OrderStatus })
    @IsEnum(OrderStatus)
    status: OrderStatus;

    @ApiPropertyOptional({ description: 'Bắt buộc khi chuyển sang trạng thái cancelled' })
    @IsString()
    @MaxLength(500)
    @IsOptional()
    reason?: string;
}

export class UpdatePaymentStatusDto {
    @ApiProperty({ enum: PaymentStatus })
    @IsEnum(PaymentStatus)
    paymentStatus: PaymentStatus;
}

export class UpdateOrderSourceDto {
    @ApiProperty({ enum: STAFF_ORDER_SOURCES, description: 'Không nhận `website`' })
    @IsIn(STAFF_ORDER_SOURCES, { message: 'Nguồn đơn không hợp lệ' })
    source: OrderSource;
}

export class CancelOrderDto {
    @ApiPropertyOptional({ example: 'Khách đổi ý' })
    @IsString()
    @MaxLength(500)
    @IsOptional()
    reason?: string;
}
