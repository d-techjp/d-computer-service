import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { resolveApiKeyStatus } from '../domain/api-key-secret';
import type { ApiKey } from '../entities/api-key.entity';
import { ApiKeyScope, ApiKeyStatus } from '../enums/api-key.enum';

/** Thông tin key cho trang quản trị — liệt kê từng trường để không lọt `keyHash`. */
export class ApiKeyViewDto {
    @ApiProperty({ format: 'uuid' })
    id: string;

    @ApiProperty({ example: 'Máy shop Osaka' })
    name: string;

    @ApiProperty({ example: 'dcs_live_a1B2c3', description: 'Đoạn đầu của key để nhận diện' })
    prefix: string;

    @ApiProperty({ enum: ApiKeyScope, isArray: true })
    scopes: ApiKeyScope[];

    @ApiProperty({ enum: ApiKeyStatus })
    status: ApiKeyStatus;

    @ApiProperty()
    createdAt: Date;

    @ApiPropertyOptional({ type: String, nullable: true })
    createdByName: string | null;

    @ApiPropertyOptional({ type: Date, nullable: true })
    expiresAt: Date | null;

    @ApiPropertyOptional({ type: Date, nullable: true })
    revokedAt: Date | null;

    @ApiPropertyOptional({ type: Date, nullable: true, description: 'Sai số tối đa 1 phút' })
    lastUsedAt: Date | null;

    @ApiPropertyOptional({ type: String, nullable: true })
    lastUsedIp: string | null;

    static from(apiKey: ApiKey): ApiKeyViewDto {
        return {
            id: apiKey.id,
            name: apiKey.name,
            prefix: apiKey.prefix,
            scopes: apiKey.scopes,
            status: resolveApiKeyStatus(apiKey),
            createdAt: apiKey.createdAt,
            createdByName: apiKey.createdBy?.fullName ?? null,
            expiresAt: apiKey.expiresAt,
            revokedAt: apiKey.revokedAt,
            lastUsedAt: apiKey.lastUsedAt,
            lastUsedIp: apiKey.lastUsedIp,
        };
    }
}

export class CreatedApiKeyDto extends ApiKeyViewDto {
    @ApiProperty({
        example: 'dcs_live_EXAMPLE_ONLY',
        description: 'Key đầy đủ — CHỈ trả về một lần này, không xem lại được',
    })
    key: string;
}
