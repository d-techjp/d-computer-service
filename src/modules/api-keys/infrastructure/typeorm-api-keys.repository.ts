import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApiKeysRepository } from '../domain/api-keys.repository';
import { ApiKey } from '../entities/api-key.entity';

/** Adapter TypeORM/Postgres cho `ApiKeysRepository`. */
@Injectable()
export class TypeOrmApiKeysRepository extends ApiKeysRepository {
    constructor(@InjectRepository(ApiKey) private readonly repo: Repository<ApiKey>) {
        super();
    }

    create(data: Partial<ApiKey>): ApiKey {
        return this.repo.create(data);
    }

    save(apiKey: ApiKey): Promise<ApiKey> {
        return this.repo.save(apiKey);
    }

    findAll(): Promise<ApiKey[]> {
        return this.repo.find({ relations: { createdBy: true }, order: { createdAt: 'DESC' } });
    }

    findById(id: string): Promise<ApiKey | null> {
        return this.repo.findOne({ where: { id }, relations: { createdBy: true } });
    }

    findByHash(keyHash: string): Promise<ApiKey | null> {
        return this.repo.findOne({ where: { keyHash } });
    }

    async markUsed(id: string, usedAt: Date, ip: string | null): Promise<void> {
        await this.repo.update({ id }, { lastUsedAt: usedAt, lastUsedIp: ip });
    }
}
