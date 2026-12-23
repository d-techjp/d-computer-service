import { Transform } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';
import { toSanitizedRichText } from '../../../common/transformers/transform.helpers';

export class UpdateProductDescriptionDto {
    @ApiProperty({ description: 'Nội dung mô tả chi tiết (HTML) từ rich text editor' })
    // Lọc trước khi kiểm tra độ dài và lưu — xem `sanitizeRichText`
    @Transform(toSanitizedRichText)
    @IsString()
    content: string;
}
