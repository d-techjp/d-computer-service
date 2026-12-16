import type { ApiKey } from '../entities/api-key.entity';

/** Port cho persistence của API key — abstract class để dùng thẳng làm DI token. */
export abstract class ApiKeysRepository {
    abstract create(data: Partial<ApiKey>): ApiKey;

    abstract save(apiKey: ApiKey): Promise<ApiKey>;

    /** Mọi key kể cả đã thu hồi, mới nhất trước, kèm người tạo. */
    abstract findAll(): Promise<ApiKey[]>;

    abstract findById(id: string): Promise<ApiKey | null>;

    abstract findByHash(keyHash: string): Promise<ApiKey | null>;

    abstract markUsed(id: string, usedAt: Date, ip: string | null): Promise<void>;
}
