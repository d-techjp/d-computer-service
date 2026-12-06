import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayUnique, IsArray, IsUUID } from 'class-validator';

export class SetCategoryRefinementsDto {
    @ApiProperty({
        type: [String],
        format: 'uuid',
        description:
            'Thuộc tính làm bộ lọc RIÊNG của danh mục, thứ tự mảng = thứ tự hiển thị. ' +
            'Thay nguyên danh sách; phần thừa kế từ danh mục cha không gửi ở đây.',
    })
    @IsArray()
    @ArrayMaxSize(30)
    @ArrayUnique()
    @IsUUID('4', { each: true })
    attributeIds: string[];
}

export class SetProductAttributesDto {
    @ApiProperty({
        type: [String],
        format: 'uuid',
        description: 'Toàn bộ value id sản phẩm mang (thay nguyên danh sách). Mảng rỗng = gỡ hết.',
    })
    @IsArray()
    @ArrayMaxSize(100)
    @ArrayUnique()
    @IsUUID('4', { each: true })
    valueIds: string[];
}
