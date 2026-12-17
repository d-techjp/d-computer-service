import { ApiProperty } from '@nestjs/swagger';
import { ProductCondition, ProductStatus } from '../../products/entities/product.entity';
import { SyncStockMode } from './sync-catalog.dto';

export class SyncCategoryDto {
    @ApiProperty({ format: 'uuid' })
    id: string;

    @ApiProperty({ example: 'メモリ' })
    name: string;

    @ApiProperty({ example: 'PCパーツ > メモリ', description: 'Đường dẫn từ danh mục gốc' })
    path: string;

    @ApiProperty({ type: String, format: 'uuid', nullable: true })
    parentId: string | null;
}

export class SyncBrandDto {
    @ApiProperty({ format: 'uuid' })
    id: string;

    @ApiProperty({ example: 'Samsung' })
    name: string;
}

export class SyncAttributeValueDto {
    @ApiProperty({ format: 'uuid', description: 'Gửi id này vào `attributeValueIds`' })
    id: string;

    @ApiProperty({ example: 'DDR5' })
    value: string;
}

export class SyncAttributeDto {
    @ApiProperty({ format: 'uuid' })
    id: string;

    @ApiProperty({ example: 'ram_type' })
    code: string;

    @ApiProperty({ example: 'Loại RAM' })
    name: string;

    @ApiProperty({ description: 'false = chỉ được chọn một giá trị' })
    allowMultiple: boolean;

    @ApiProperty({ type: [SyncAttributeValueDto] })
    values: SyncAttributeValueDto[];
}

/** Ba số tồn, cùng nghĩa với `/sync/inventory`; null khi hàng không đếm tồn riêng. */
export class SyncStockDto {
    @ApiProperty({ type: Number, example: 12, nullable: true, description: 'Tồn thực ở shop' })
    onHand: number | null;

    @ApiProperty({ type: Number, example: 2, nullable: true, description: 'Đang giữ cho đơn' })
    reserved: number | null;

    @ApiProperty({ type: Number, example: 10, nullable: true, description: 'Còn bán được' })
    available: number | null;
}

export class SyncLookupDto extends SyncStockDto {
    @ApiProperty({ format: 'uuid' })
    variantId: string;

    @ApiProperty({ format: 'uuid' })
    productId: string;

    @ApiProperty({ example: 'MEM-SAMS-0001' })
    sku: string;

    @ApiProperty({ type: String, example: '4901234567894', nullable: true })
    barcode: string | null;

    @ApiProperty()
    productName: string;

    @ApiProperty()
    variantName: string;

    @ApiProperty({ example: 15000, description: 'Giá bán bằng yên, đã gồm thuế' })
    price: number;

    @ApiProperty({ enum: ProductCondition })
    condition: ProductCondition;

    @ApiProperty({ enum: ProductStatus, description: '`draft` = đang chờ nhân viên duyệt' })
    productStatus: ProductStatus;

    @ApiProperty({ enum: SyncStockMode, description: 'Chỉ nhập / xuất được khi là `tracked`' })
    stockMode: SyncStockMode;
}
