import { ApiProperty } from '@nestjs/swagger';
import { IsJWT } from 'class-validator';

/**
 * Không kèm `captchaToken`: ID token Google đã được xác minh chữ ký và `aud`,
 * muốn có nó bot phải qua được đăng nhập của Google — Turnstile ở đây là thừa.
 */
export class GoogleLoginDto {
    @ApiProperty({ description: 'ID token (credential) do Google Identity Services trả về' })
    @IsJWT({ message: 'ID token Google không hợp lệ' })
    idToken: string;
}
