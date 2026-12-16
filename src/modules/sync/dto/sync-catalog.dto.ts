import { ApiProperty } from '@nestjs/swagger';

export enum SyncProductStatus {
    ACTIVE = 'active',
    INACTIVE = 'inactive',
}

/** Một dòng = một biến thể, vì SKU và giá nằm ở biến thể. */
export class SyncProductDto {
    @ApiProperty({ format: 'uuid', description: 'Cố định — dùng làm khoá chống nhập trùng' })
    variantId: string;

    @ApiProperty({ format: 'uuid' })
    productId: string;

    @ApiProperty({ example: 'SSD-SAMSUNG-001' })
    sku: string;

    @ApiProperty({ example: 'Samsung 990 PRO' })
    productName: string;

    @ApiProperty({ example: '1TB' })
    variantName: string;

    @ApiProperty({ example: 15000, description: 'Giá bán bằng yên, đã gồm thuế' })
    price: number;

    @ApiProperty({
        default: false,
        description: '取り寄せ品 — giá thương lượng, `price` chỉ tham khảo',
    })
    isPriceOnRequest: boolean;

    @ApiProperty({
        enum: SyncProductStatus,
        description: 'Hết hàng vẫn là active (đang bán) — xem số lượng ở /sync/inventory',
    })
    status: SyncProductStatus;

    @ApiProperty({ default: false })
    isDeleted: boolean;

    @ApiProperty()
    updatedAt: Date;
}

export enum SyncStockMode {
    /** Có đếm tồn kho. */
    TRACKED = 'tracked',
    /** Không đếm tồn (dịch vụ, hàng đặt trước). */
    UNTRACKED = 'untracked',
    /** Combo lấy hàng từ linh kiện — xem tồn ở từng linh kiện. */
    BUNDLE = 'bundle',
}

export class SyncInventoryDto {
    @ApiProperty({ format: 'uuid', description: 'Cố định — dùng làm khoá chống nhập trùng' })
    variantId: string;

    @ApiProperty({ format: 'uuid' })
    productId: string;

    @ApiProperty({ example: 'SSD-SAMSUNG-001' })
    sku: string;

    @ApiProperty({ example: 'main', description: 'Hiện chỉ có một cửa hàng / một kho' })
    location: string;

    @ApiProperty({
        enum: SyncStockMode,
        description: 'Khác `tracked` thì ba số onHand / reserved / available là null',
    })
    stockMode: SyncStockMode;

    @ApiProperty({
        type: Number,
        example: 12,
        nullable: true,
        description: 'Tồn thực ở shop = available + reserved',
    })
    onHand: number | null;

    @ApiProperty({
        type: Number,
        example: 2,
        nullable: true,
        description: 'Đang giữ cho đơn chưa giao (pending, confirmed, processing)',
    })
    reserved: number | null;

    @ApiProperty({ type: Number, example: 10, nullable: true, description: 'Còn bán được' })
    available: number | null;

    @ApiProperty({
        type: Number,
        example: null,
        nullable: true,
        description: 'Hàng đang đặt từ nhà cung cấp — hệ thống chưa quản lý nên luôn là null',
    })
    incomingFromSupplier: number | null;

    @ApiProperty({ type: String, example: 'Chưa có dữ liệu', nullable: true })
    incomingNote: string | null;

    @ApiProperty({ default: false, description: '取り寄せ品 — hàng phải đặt, giá thương lượng' })
    isPriceOnRequest: boolean;

    @ApiProperty({ default: false })
    isDeleted: boolean;

    @ApiProperty()
    updatedAt: Date;
}
