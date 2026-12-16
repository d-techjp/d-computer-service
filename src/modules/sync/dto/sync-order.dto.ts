import { ApiProperty } from '@nestjs/swagger';
import {
    OrderChannel,
    OrderSource,
    OrderStatus,
    PaymentMethod,
    PaymentStatus,
} from '../../orders/enums/order.enum';

export class SyncAddressDto {
    @ApiProperty({ example: '難波1-2-3', nullable: true, type: String })
    street: string | null;

    @ApiProperty({ example: null, nullable: true, type: String })
    ward: string | null;

    @ApiProperty({ example: '大阪市中央区', nullable: true, type: String })
    district: string | null;

    @ApiProperty({ example: '大阪府', nullable: true, type: String })
    province: string | null;
}

export class SyncCustomerDto {
    @ApiProperty({ example: '山田 太郎', nullable: true, type: String })
    name: string | null;

    @ApiProperty({ example: '09000000000', nullable: true, type: String })
    phone: string | null;

    @ApiProperty({ type: SyncAddressDto, nullable: true })
    address: SyncAddressDto | null;
}

export class SyncOrderItemDto {
    @ApiProperty({ format: 'uuid' })
    id: string;

    @ApiProperty({
        type: String,
        format: 'uuid',
        nullable: true,
        example: null,
        description:
            'Khác null = linh kiện nằm trong combo, trỏ tới dòng combo. Dòng này có giá 0: ' +
            'tiền nằm ở dòng combo, hàng xuất kho nằm ở dòng linh kiện',
    })
    parentItemId: string | null;

    @ApiProperty({ type: String, format: 'uuid', nullable: true })
    productId: string | null;

    @ApiProperty({ type: String, format: 'uuid', nullable: true })
    variantId: string | null;

    @ApiProperty({ example: 'SSD-SAMSUNG-001' })
    sku: string;

    @ApiProperty({ example: 'Samsung 990 PRO' })
    productName: string;

    @ApiProperty({ type: String, example: '1TB', nullable: true })
    variantName: string | null;

    @ApiProperty({ example: 2 })
    quantity: number;

    @ApiProperty({ example: 15000, description: 'Đơn giá lúc đặt, đã gồm thuế' })
    unitPrice: number;

    @ApiProperty({ example: 30000 })
    lineTotal: number;
}

export class SyncOrderDto {
    @ApiProperty({ format: 'uuid', description: 'Cố định — dùng làm khoá chống nhập trùng' })
    id: string;

    @ApiProperty({ example: 'DH20261201-0001', description: 'Mã đơn hiển thị, cố định' })
    code: string;

    @ApiProperty({ enum: OrderChannel, description: 'online = website, in_store = tại quầy' })
    channel: OrderChannel;

    @ApiProperty({ enum: OrderSource, description: 'Khách đến từ đâu (thống kê)' })
    source: OrderSource;

    @ApiProperty({
        enum: OrderStatus,
        example: OrderStatus.CONFIRMED,
        description: 'awaiting_payment = khách chưa trả tiền online, chưa tính là đơn bán',
    })
    status: OrderStatus;

    @ApiProperty({ enum: PaymentStatus, example: PaymentStatus.PAID })
    paymentStatus: PaymentStatus;

    @ApiProperty({ enum: PaymentMethod, example: PaymentMethod.STRIPE })
    paymentMethod: PaymentMethod;

    @ApiProperty()
    createdAt: Date;

    @ApiProperty()
    updatedAt: Date;

    @ApiProperty({ type: Date, nullable: true })
    paidAt: Date | null;

    @ApiProperty({ type: Date, nullable: true })
    completedAt: Date | null;

    @ApiProperty({ type: Date, nullable: true, example: null })
    cancelledAt: Date | null;

    @ApiProperty({ default: false, description: 'true = đơn đã bị xoá khỏi hệ thống' })
    isDeleted: boolean;

    @ApiProperty({
        type: SyncCustomerDto,
        nullable: true,
        description: 'null khi đơn tại quầy không ghi thông tin khách',
    })
    customer: SyncCustomerDto | null;

    @ApiProperty({ type: [SyncOrderItemDto] })
    items: SyncOrderItemDto[];

    @ApiProperty({ example: 'JPY' })
    currency: 'JPY';

    @ApiProperty({ example: 30000, description: 'Tổng tiền hàng' })
    subtotal: number;

    @ApiProperty({ example: 0 })
    discount: number;

    @ApiProperty({ example: 800 })
    shippingFee: number;

    @ApiProperty({ example: 0, description: 'Phí lắp ráp PC' })
    assemblyFee: number;

    @ApiProperty({
        example: 30800,
        description: 'subtotal - discount + shippingFee + assemblyFee, đã gồm thuế',
    })
    total: number;

    @ApiProperty({
        example: 0,
        description:
            'Số thuế nằm trong total. Hiện luôn là 0 = CHƯA XÁC ĐỊNH, không phải miễn thuế: ' +
            'mọi giá và total đều đã gồm thuế',
    })
    taxIncluded: number;
}
