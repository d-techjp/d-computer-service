import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
    IsEmail,
    IsIn,
    IsInt,
    IsOptional,
    IsString,
    IsUUID,
    MaxLength,
    Min,
} from 'class-validator';
import { toTrimmed } from '../../../common/transformers/transform.helpers';
import {
    IN_STORE_PAYMENT_METHODS,
    OrderSource,
    PaymentMethod,
    STAFF_ORDER_SOURCES,
} from '../../orders/enums/order.enum';

/**
 * Tạo đơn tại quầy từ cấu hình. Linh kiện, khách và phí lắp ráp lấy từ cấu hình
 * ở server — FE chỉ chọn cách thu tiền và các thông tin phụ của lúc chốt đơn.
 */
export class CreatePcBuildOrderDto {
    @ApiPropertyOptional({
        enum: IN_STORE_PAYMENT_METHODS,
        default: PaymentMethod.CASH,
        description:
            '`cash` / `bank_transfer`: đã nhận tiền → đơn `completed` + `paid`, trừ kho ngay. ' +
            '`stripe_terminal`: đơn chờ máy POS — gọi tiếp `POST /admin/pos/orders/:id/collect`',
    })
    @IsIn(IN_STORE_PAYMENT_METHODS, { message: 'Phương thức thanh toán tại quầy không hợp lệ' })
    @IsOptional()
    paymentMethod?: PaymentMethod;

    @ApiPropertyOptional({ example: 'khach@example.com', description: 'Có thì gửi biên nhận' })
    @Transform(toTrimmed)
    @IsEmail({}, { message: 'Email không hợp lệ' })
    @MaxLength(255)
    @IsOptional()
    customerEmail?: string;

    @ApiPropertyOptional({ example: 1000, description: 'Giảm giá lúc chốt đơn (yên)' })
    @Type(() => Number)
    @IsInt({ message: 'Giảm giá phải là số yên nguyên' })
    @Min(0)
    @IsOptional()
    discount?: number;

    @ApiPropertyOptional({ description: 'Ghi chú thêm vào đơn (sau mã cấu hình)' })
    @Transform(toTrimmed)
    @IsString()
    @MaxLength(300)
    @IsOptional()
    note?: string;

    @ApiPropertyOptional({
        format: 'uuid',
        description:
            'Nhân viên bán (từ `GET /admin/pos/staff`). Bỏ trống = tài khoản đang đăng nhập',
    })
    @IsUUID()
    @IsOptional()
    salesStaffId?: string;

    @ApiPropertyOptional({
        enum: STAFF_ORDER_SOURCES,
        default: OrderSource.STORE,
        description: 'Khách đến từ đâu (thống kê dashboard). Không nhận `website`',
    })
    @IsIn(STAFF_ORDER_SOURCES, { message: 'Nguồn đơn không hợp lệ' })
    @IsOptional()
    source?: OrderSource;
}
