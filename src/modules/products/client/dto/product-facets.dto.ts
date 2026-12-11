import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ProductFacetOptionDto {
    @ApiProperty({ format: 'uuid' }) id: string;
    @ApiProperty() label: string;
    @ApiProperty({ description: 'Số sản phẩm sẽ khớp nếu tích thêm lựa chọn này' })
    count: number;
    @ApiProperty() selected: boolean;
}

export class ProductBrandFacetDto extends ProductFacetOptionDto {
    @ApiProperty({ description: 'Giá trị gửi lại ở tham số `brand`' }) slug: string;
}

export class ProductAttributeFacetDto {
    @ApiProperty({ format: 'uuid' }) id: string;
    @ApiProperty() code: string;
    @ApiProperty() name: string;
    @ApiProperty({ type: [ProductFacetOptionDto], description: 'id gửi lại ở tham số `values`' })
    values: ProductFacetOptionDto[];
}

export class ProductPriceFacetDto {
    @ApiProperty({ example: '50000-100000', description: 'Giá trị gửi lại ở `priceRanges`' })
    key: string;
    @ApiProperty({ description: 'Từ (gồm), JPY đã gồm thuế' }) min: number;
    @ApiPropertyOptional({ nullable: true, description: 'Đến (không gồm); null = trở lên' })
    max: number | null;
    @ApiProperty() count: number;
    @ApiProperty() selected: boolean;
}

export class ProductFacetsDto {
    @ApiProperty({ description: 'Số sản phẩm khớp mọi bộ lọc đang chọn' }) total: number;

    @ApiProperty({ type: [ProductBrandFacetDto] }) brands: ProductBrandFacetDto[];

    @ApiProperty({
        type: [ProductAttributeFacetDto],
        description: 'Bộ lọc của danh mục đang xem (gồm thừa kế); rỗng khi không gửi `category`',
    })
    attributes: ProductAttributeFacetDto[];

    @ApiProperty({
        type: [ProductPriceFacetDto],
        description: 'Chỉ gồm khoảng có sản phẩm hoặc đang chọn',
    })
    priceRanges: ProductPriceFacetDto[];
}
