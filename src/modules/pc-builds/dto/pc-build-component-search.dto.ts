import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaginationMeta } from '../../../common/dto/paginated-result.dto';

export class PcBuildComponentRowDto {
    @ApiProperty({ format: 'uuid' }) variantId: string;
    @ApiProperty({ format: 'uuid' }) productId: string;
    @ApiProperty() productName: string;
    @ApiProperty({ description: 'Rỗng nếu trùng tên sản phẩm' }) variantName: string;
    @ApiProperty() sku: string;
    @ApiPropertyOptional({ nullable: true }) thumbnail: string | null;
    @ApiPropertyOptional({ nullable: true }) brandName: string | null;
    @ApiProperty({ description: 'Giá bán hiện tại (JPY, đã gồm thuế)' }) price: number;
    @ApiProperty() stock: number;
    @ApiProperty() trackInventory: boolean;
    @ApiPropertyOptional({ nullable: true }) warrantyMonths: number | null;
    @ApiProperty({ description: 'false = sản phẩm nháp / hết hàng / đã tắt — vẫn chọn được' })
    sellable: boolean;
}

export class FacetOptionDto {
    @ApiProperty({ format: 'uuid' }) id: string;
    @ApiProperty() label: string;
    @ApiProperty({ description: 'Số sản phẩm sẽ khớp nếu tích thêm lựa chọn này' })
    count: number;
    @ApiProperty() selected: boolean;
}

export class AttributeFacetDto {
    @ApiProperty({ format: 'uuid' }) id: string;
    @ApiProperty() code: string;
    @ApiProperty() name: string;
    @ApiProperty({ type: [FacetOptionDto] }) values: FacetOptionDto[];
}

export class PcBuildComponentFacetsDto {
    @ApiProperty({ type: [FacetOptionDto] }) brands: FacetOptionDto[];

    @ApiProperty({
        type: [AttributeFacetDto],
        description: 'Theo thứ tự bộ lọc của danh mục; chỉ gồm giá trị có hàng hoặc đang tích',
    })
    attributes: AttributeFacetDto[];
}

export class PcBuildComponentSearchDto {
    @ApiProperty({ type: [PcBuildComponentRowDto] }) items: PcBuildComponentRowDto[];
    @ApiProperty({ type: PaginationMeta }) meta: PaginationMeta;
    @ApiProperty({ type: PcBuildComponentFacetsDto }) facets: PcBuildComponentFacetsDto;
}
