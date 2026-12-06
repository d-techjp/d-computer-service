import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { OrderStatus, PaymentMethod, PaymentStatus } from '../../orders/enums/order.enum';
import { PcBuildItem } from '../entities/pc-build-item.entity';
import { PcBuild } from '../entities/pc-build.entity';
import { PcBuildSlot } from '../enums/pc-build-slot.enum';

export class PcBuildSlotDto {
    @ApiProperty({ enum: PcBuildSlot })
    slot: PcBuildSlot;

    @ApiProperty({ example: 'CPU' })
    label: string;

    @ApiProperty({ example: 'CPU', description: '`categories.sku_code` của nhóm' })
    categoryCode: string;

    @ApiPropertyOptional({
        format: 'uuid',
        nullable: true,
        description: 'Danh mục ứng với mã — null nếu chưa có danh mục mang mã này',
    })
    categoryId: string | null;
}

/** Tình trạng HIỆN TẠI của linh kiện, so với snapshot đã lưu */
export class PcBuildItemLiveDto {
    @ApiProperty({ example: 21000, description: 'Giá bán hiện tại (税込)' })
    price: number;

    @ApiProperty({ example: 3 })
    stock: number;

    @ApiProperty()
    trackInventory: boolean;

    @ApiProperty({ description: 'Biến thể bật bán VÀ sản phẩm đang `active`' })
    sellable: boolean;

    @ApiPropertyOptional({ nullable: true })
    thumbnail: string | null;
}

/** Linh kiện tra được bằng mã quét, kèm nhóm đã suy ra — để thêm thẳng vào đúng dòng */
export class PcBuildComponentDto extends PcBuildItemLiveDto {
    @ApiProperty({ format: 'uuid' })
    variantId: string;

    @ApiProperty({ enum: PcBuildSlot })
    slot: PcBuildSlot;

    @ApiProperty({ example: 'CPU-INT-0001' })
    sku: string;

    @ApiProperty({ example: 'Intel Core i5-12400F' })
    productName: string;

    @ApiProperty({ example: '', description: 'Rỗng khi trùng tên sản phẩm' })
    variantName: string;
}

export class PcBuildItemDetailDto extends PcBuildItem {
    @ApiPropertyOptional({
        type: PcBuildItemLiveDto,
        nullable: true,
        description: 'null = biến thể/sản phẩm đã bị xoá',
    })
    live: PcBuildItemLiveDto | null;

    @ApiProperty({ description: 'Giá hiện tại khác đơn giá đã lưu — lưu lại để cập nhật' })
    priceChanged: boolean;

    @ApiProperty({ description: 'Có quản kho và tồn hiện tại < số lượng cần' })
    shortage: boolean;
}

/** Tóm tắt đơn đã tạo từ cấu hình — đủ để hiện badge trạng thái và link sang đơn */
export class PcBuildOrderSummaryDto {
    @ApiProperty({ format: 'uuid' })
    id: string;

    @ApiProperty({ example: 'DH20261206-0001' })
    code: string;

    @ApiProperty({ enum: OrderStatus })
    status: OrderStatus;

    @ApiProperty({ enum: PaymentStatus })
    paymentStatus: PaymentStatus;

    @ApiProperty({ enum: PaymentMethod })
    paymentMethod: PaymentMethod;

    @ApiProperty({ example: 135500 })
    total: number;

    @ApiProperty()
    createdAt: Date;
}

export class PcBuildDetailDto extends PcBuild {
    @ApiProperty({ type: [PcBuildItemDetailDto] })
    declare items: PcBuildItemDetailDto[];

    @ApiProperty({ example: 12318, description: 'Thuế 10% nằm trong `total`, làm tròn xuống' })
    includedTax: number;

    @ApiPropertyOptional({ nullable: true, example: 'Nguyễn Văn A' })
    createdByName: string | null;

    @ApiPropertyOptional({ nullable: true })
    updatedByName: string | null;

    @ApiProperty({
        type: [PcBuildOrderSummaryDto],
        description: 'Các đơn đã tạo từ cấu hình, mới nhất trước',
    })
    orders: PcBuildOrderSummaryDto[];
}

export class PcBuildListItemDto extends PcBuild {
    @ApiProperty({ example: 9 })
    itemCount: number;

    @ApiProperty({
        type: [PcBuildOrderSummaryDto],
        description: 'Các đơn đã tạo từ cấu hình, mới nhất trước',
    })
    orders: PcBuildOrderSummaryDto[];

    @ApiPropertyOptional({ nullable: true })
    createdByName: string | null;
}

export class PcBuildCustomerDto {
    @ApiProperty({ format: 'uuid' })
    id: string;

    @ApiProperty({ example: 'SCOTT LA' })
    fullName: string;

    @ApiProperty({ nullable: true })
    phone: string | null;

    @ApiProperty({ nullable: true })
    email: string | null;
}

export class PcBuildShopDto {
    @ApiProperty({ example: 'D Computer' })
    name: string;

    @ApiProperty({ example: '080-6473-2260' })
    phone: string;

    @ApiProperty({ example: '' })
    hotline: string;

    @ApiProperty({ example: '大阪市西成区玉出東1丁目3番16号ドエル1番館 103' })
    address: string;

    @ApiPropertyOptional({ nullable: true, example: 'T1234567890123' })
    invoiceRegistrationNumber: string | null;
}

export class PcBuildInvoiceDto {
    @ApiProperty({ type: PcBuildShopDto })
    shop: PcBuildShopDto;

    @ApiProperty({ type: PcBuildDetailDto })
    pcBuild: PcBuildDetailDto;
}
