import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { toLowerTrimmed, toTrimmed } from '../../../../common/transformers/transform.helpers';
import { CaptchaTokenDto } from '../../../auth/client/dto/captcha-token.dto';

/** Tin nhắn từ form Liên hệ của storefront — khách vãng lai cũng gửi được. */
export class CreateContactMessageDto extends CaptchaTokenDto {
    @ApiProperty({ example: '山田 太郎' })
    @Transform(toTrimmed)
    @IsString()
    @MinLength(1, { message: 'Vui lòng nhập họ tên' })
    @MaxLength(100)
    name: string;

    @ApiProperty({ example: 'taro@example.com', description: 'Cửa hàng trả lời về địa chỉ này' })
    @Transform(toLowerTrimmed)
    @IsEmail({}, { message: 'Email không hợp lệ' })
    @MaxLength(255)
    email: string;

    @ApiPropertyOptional({ example: '090-1234-5678' })
    @Transform(toTrimmed)
    @IsString()
    @MaxLength(30)
    @IsOptional()
    phone?: string;

    @ApiProperty({ example: '商品について' })
    @Transform(toTrimmed)
    @IsString()
    @MinLength(1, { message: 'Vui lòng nhập tiêu đề' })
    @MaxLength(150)
    subject: string;

    @ApiProperty({ description: 'Nội dung, 10–3000 ký tự' })
    @Transform(toTrimmed)
    @IsString()
    @MinLength(10, { message: 'Nội dung quá ngắn (tối thiểu 10 ký tự)' })
    @MaxLength(3000, { message: 'Nội dung quá dài (tối đa 3000 ký tự)' })
    message: string;
}

/** Khách đã đăng nhập có thể gắn tin nhắn với một đơn hàng của chính mình. */
export class CreateAccountContactMessageDto extends CreateContactMessageDto {
    @ApiPropertyOptional({
        format: 'uuid',
        description: 'Đơn hàng cần trao đổi — phải là đơn của người đang đăng nhập',
    })
    @IsUUID()
    @IsOptional()
    orderId?: string;
}
