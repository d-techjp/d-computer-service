import {
    BadRequestException,
    ForbiddenException,
    HttpException,
    HttpStatus,
    Injectable,
    NotFoundException,
    UnauthorizedException,
} from '@nestjs/common';
import { generateApiKey, hashApiKey, resolveApiKeyStatus } from '../domain/api-key-secret';
import { ApiKeysRepository } from '../domain/api-keys.repository';
import { ApiKeyViewDto, type CreatedApiKeyDto } from '../dto/api-key-view.dto';
import type { CreateApiKeyDto } from '../dto/create-api-key.dto';
import type { ApiKey } from '../entities/api-key.entity';
import { ApiKeyScope, ApiKeyStatus } from '../enums/api-key.enum';
import { ApiKeyRateLimiter } from './api-key-rate-limiter';

/** Ghi `lastUsedAt` thưa ra để mỗi lần đọc dữ liệu không kéo theo một lần ghi DB. */
const LAST_USED_REFRESH_MS = 60_000;

@Injectable()
export class ApiKeysService {
    constructor(
        private readonly repository: ApiKeysRepository,
        private readonly rateLimiter: ApiKeyRateLimiter,
    ) {}

    async findAll(): Promise<ApiKeyViewDto[]> {
        return (await this.repository.findAll()).map((key) => ApiKeyViewDto.from(key));
    }

    async create(dto: CreateApiKeyDto, createdById: string): Promise<CreatedApiKeyDto> {
        const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : null;
        if (expiresAt && expiresAt <= new Date()) {
            throw new BadRequestException('Ngày hết hạn phải ở tương lai');
        }

        const { plainKey, prefix, keyHash } = generateApiKey();
        const { id } = await this.repository.save(
            this.repository.create({
                name: dto.name,
                prefix,
                keyHash,
                scopes: dto.canWrite
                    ? [ApiKeyScope.SYNC_READ, ApiKeyScope.SYNC_WRITE]
                    : [ApiKeyScope.SYNC_READ],
                expiresAt,
                createdById,
            }),
        );
        return { ...ApiKeyViewDto.from(await this.findOrFail(id)), key: plainKey };
    }

    async revoke(id: string): Promise<ApiKeyViewDto> {
        const apiKey = await this.findOrFail(id);
        if (apiKey.revokedAt) throw new BadRequestException('API key này đã bị thu hồi trước đó');

        apiKey.revokedAt = new Date();
        await this.repository.save(apiKey);
        return ApiKeyViewDto.from(apiKey);
    }

    /** Kiểm tra key máy khách gửi lên; mọi lý do từ chối đều ném HttpException. */
    async authenticate(
        plainKey: string | undefined,
        scope: ApiKeyScope,
        ip: string | null,
        /** Gọi ngay khi nhận ra key, trước các bước có thể chặn (thu hồi, scope, 429). */
        onIdentified?: (apiKey: ApiKey) => void,
    ): Promise<ApiKey> {
        if (!plainKey) throw new UnauthorizedException('Thiếu API key (header X-API-Key)');

        const apiKey = await this.repository.findByHash(hashApiKey(plainKey));
        if (!apiKey) throw new UnauthorizedException('API key không hợp lệ');
        onIdentified?.(apiKey);

        const status = resolveApiKeyStatus(apiKey);
        if (status === ApiKeyStatus.REVOKED) {
            throw new UnauthorizedException('API key đã bị thu hồi');
        }
        if (status === ApiKeyStatus.EXPIRED) {
            throw new UnauthorizedException('API key đã hết hạn');
        }
        if (!apiKey.scopes.includes(scope)) {
            throw new ForbiddenException(`API key thiếu quyền: ${scope}`);
        }
        if (!(await this.rateLimiter.isAllowed(apiKey.id))) {
            throw new HttpException(
                'Gọi API quá nhanh, vui lòng thử lại sau 1 phút',
                HttpStatus.TOO_MANY_REQUESTS,
            );
        }
        await this.touch(apiKey, ip);
        return apiKey;
    }

    private async touch(apiKey: ApiKey, ip: string | null): Promise<void> {
        const now = new Date();
        const lastUsed = apiKey.lastUsedAt?.getTime() ?? 0;
        if (now.getTime() - lastUsed < LAST_USED_REFRESH_MS) return;
        await this.repository.markUsed(apiKey.id, now, ip);
    }

    private async findOrFail(id: string): Promise<ApiKey> {
        const apiKey = await this.repository.findById(id);
        if (!apiKey) throw new NotFoundException('Không tìm thấy API key');
        return apiKey;
    }
}
