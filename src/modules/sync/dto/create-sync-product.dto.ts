import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type, type TransformFnParams } from 'class-transformer';
import {
    ArrayMaxSize,
    ArrayUnique,
    IsArray,
    IsEmpty,
    IsEnum,
    IsInt,
    IsOptional,
    IsString,
    IsUUID,
    Matches,
    Max,
    MaxLength,
    Min,
    MinLength,
    ValidateNested,
} from 'class-validator';
import {
    toJsonArrayOf,
    toStringArray,
    toTrimmed,
} from '../../../common/transformers/transform.helpers';
import { SKU_MESSAGE, SKU_RULE } from '../../../common/utils/sku-code.util';
import { ProductSpecificationDto } from '../../products/dto/product-specification.dto';
import { ProductCondition, ProductStatus } from '../../products/entities/product.entity';
import { MAX_IMAGES_PER_REQUEST } from '../../uploads/constants/upload.constants';

const MAX_PRICE = 999_999_999;
export const SYNC_MAX_QUANTITY = 100_000;

/**
 * Form-data không gửi được "không có" nên máy khách hay gửi chuỗi rỗng. Phải đổi
 * thành undefined: lưu barcode '' thì sản phẩm thứ hai bỏ trống barcode bị báo trùng.
 */
const toOptionalText = ({ value }: TransformFnParams): unknown => {
    const raw: unknown = value;
    return typeof raw === 'string' ? raw.trim() || undefined : raw;
};
const toOptionalCode = (params: TransformFnParams): unknown => {
    const text = toOptionalText(params);
    return typeof text === 'string' ? text.toUpperCase() : text;
};

/** Một sản phẩm một SKU. Hàng nhiều cấu hình thì nhân viên khai trên trang quản trị. */
export class CreateSyncProductDto {
    @ApiProperty({ example: 'Samsung DDR5-5600 32GB' })
    @Transform(toTrimmed)
    @IsString()
    @MinLength(2)
    @MaxLength(255)
    name: string;

    @ApiProperty({ example: 15000, minimum: 1, description: 'Giá bán bằng yên, đã gồm thuế' })
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(MAX_PRICE)
    price: number;

    // Bắt buộc, không có mặc định: hàng cũ lên web thành hàng mới là bán sai mô tả
    @ApiProperty({ enum: ProductCondition, description: 'Hàng mới hay hàng cũ (中古)' })
    @IsEnum(ProductCondition)
    condition: ProductCondition;

    @ApiProperty({ format: 'uuid', description: 'Lấy từ `GET /sync/categories`' })
    @IsUUID()
    categoryId: string;

    @ApiPropertyOptional({ format: 'uuid', description: 'Lấy từ `GET /sync/brands`' })
    @Transform(toOptionalText)
    @IsUUID()
    @IsOptional()
    brandId?: string;

    @ApiPropertyOptional({ description: 'Bỏ trống để web tự cấp theo danh mục và hãng' })
    @Transform(toOptionalCode)
    @IsString()
    @MinLength(2)
    @MaxLength(100)
    @Matches(SKU_RULE, { message: SKU_MESSAGE })
    @IsOptional()
    sku?: string;

    @ApiPropertyOptional({ example: '4901234567894', description: 'Mã vạch JAN trên hộp' })
    @Transform(toOptionalCode)
    @IsString()
    @MaxLength(64)
    @IsOptional()
    barcode?: string;

    @ApiPropertyOptional({
        default: 0,
        minimum: 0,
        description: 'Số lượng nhập ban đầu. Đã gửi ở đây thì không gọi nhập kho thêm lần nữa',
    })
    @Type(() => Number)
    @IsInt()
    @Min(0)
    @Max(SYNC_MAX_QUANTITY)
    @IsOptional()
    quantity?: number;

    @ApiPropertyOptional({ maxLength: 500 })
    @Transform(toOptionalText)
    @IsString()
    @MaxLength(500)
    @IsOptional()
    shortDescription?: string;

    @ApiPropertyOptional({ description: 'Chữ thường, xuống dòng để tách đoạn. Không nhận HTML' })
    @Transform(toOptionalText)
    @IsString()
    @MaxLength(10_000)
    @IsOptional()
    description?: string;

    @ApiPropertyOptional({
        type: [ProductSpecificationDto],
        description: 'Bảng thông số. Qua form-data thì gửi chuỗi JSON của mảng',
    })
    @Transform(toJsonArrayOf(ProductSpecificationDto))
    @IsArray()
    @ArrayMaxSize(50)
    @ValidateNested({ each: true })
    @Type(() => ProductSpecificationDto)
    @IsOptional()
    specifications?: ProductSpecificationDto[];

    @ApiPropertyOptional({
        type: [String],
        format: 'uuid',
        description:
            'Giá trị bộ lọc, lấy từ `GET /sync/categories/{id}/attributes`. Không có giá trị ' +
            'phù hợp thì bỏ qua thuộc tính đó. Qua form-data: lặp lại field hoặc gửi chuỗi JSON',
    })
    @Transform(toStringArray)
    @IsArray()
    @ArrayMaxSize(50)
    @ArrayUnique()
    @IsUUID(undefined, { each: true })
    @IsOptional()
    attributeValueIds?: string[];

    /** Multer đã tách file khỏi body, nên còn giá trị ở đây nghĩa là gửi sai kiểu (URL, base64). */
    @ApiPropertyOptional({
        type: 'array',
        items: { type: 'string', format: 'binary' },
        description: `Tối đa ${MAX_IMAGES_PER_REQUEST} ảnh JPEG / PNG / WebP, mỗi ảnh dưới 5MB. Ảnh đầu là ảnh đại diện`,
    })
    @IsEmpty({ message: 'images phải là file trong multipart/form-data' })
    images?: unknown;
}

export class SyncMissingAttributeDto {
    @ApiProperty({ format: 'uuid' })
    id: string;

    @ApiProperty({ example: 'Bus RAM' })
    name: string;
}

export class CreatedSyncProductDto {
    @ApiProperty({ format: 'uuid' })
    productId: string;

    @ApiProperty({ format: 'uuid', description: 'LƯU LẠI — dùng để nhập / xuất kho sau này' })
    variantId: string;

    @ApiProperty({ example: 'MEM-SAMS-0001' })
    sku: string;

    @ApiProperty({
        enum: [ProductStatus.DRAFT],
        description: 'Luôn là `draft`: chưa bán cho tới khi nhân viên duyệt trên trang quản trị',
    })
    status: ProductStatus.DRAFT;

    @ApiProperty({ example: 3 })
    quantity: number;

    @ApiProperty({ type: [String], description: 'URL ảnh đã lưu' })
    images: string[];

    @ApiProperty({
        type: [SyncMissingAttributeDto],
        description: 'Bộ lọc còn trống — nhân viên sẽ điền khi duyệt',
    })
    missingAttributes: SyncMissingAttributeDto[];
}
