import { HttpStatus } from '@nestjs/common';
import { generateApiKey, hashApiKey } from '../domain/api-key-secret';
import type { ApiKeysRepository } from '../domain/api-keys.repository';
import type { ApiKey } from '../entities/api-key.entity';
import { ApiKeyScope } from '../enums/api-key.enum';
import type { ApiKeyRateLimiter } from './api-key-rate-limiter';
import { ApiKeysService } from './api-keys.service';

const { plainKey, keyHash, prefix } = generateApiKey();

const setup = (data: Partial<ApiKey> = {}, allowed = true) => {
    const apiKey = {
        id: 'key-1',
        name: 'Máy shop',
        prefix,
        scopes: [ApiKeyScope.SYNC_READ],
        expiresAt: null,
        revokedAt: null,
        lastUsedAt: null,
        ...data,
    } as ApiKey;
    const repository = {
        create: jest.fn((input: Partial<ApiKey>) => input),
        save: jest.fn((input: Partial<ApiKey>) => Promise.resolve({ ...input, id: 'key-1' })),
        findById: jest.fn(() => Promise.resolve(apiKey)),
        findByHash: jest.fn((hash: string) => Promise.resolve(hash === keyHash ? apiKey : null)),
        markUsed: jest.fn(() => Promise.resolve()),
    };
    const limiter = { isAllowed: jest.fn(() => Promise.resolve(allowed)) };
    const service = new ApiKeysService(
        repository as unknown as ApiKeysRepository,
        limiter as unknown as ApiKeyRateLimiter,
    );
    return { service, repository };
};

const authenticate = (service: ApiKeysService, key: string | undefined = plainKey) =>
    service.authenticate(key, ApiKeyScope.SYNC_READ, '127.0.0.1');

describe('ApiKeysService.authenticate', () => {
    it('cho qua key hợp lệ và ghi lần dùng', async () => {
        const { service, repository } = setup();
        await authenticate(service);
        expect(repository.markUsed).toHaveBeenCalledWith('key-1', expect.any(Date), '127.0.0.1');
    });

    it('không ghi lại lần dùng khi vừa ghi chưa tới 1 phút', async () => {
        const { service, repository } = setup({ lastUsedAt: new Date() });
        await authenticate(service);
        expect(repository.markUsed).not.toHaveBeenCalled();
    });

    it.each<[string, Partial<ApiKey>, string, number]>([
        ['thiếu key', {}, '', HttpStatus.UNAUTHORIZED],
        ['key sai', {}, 'dcs_live_sai', HttpStatus.UNAUTHORIZED],
        ['đã thu hồi', { revokedAt: new Date() }, plainKey, HttpStatus.UNAUTHORIZED],
        ['hết hạn', { expiresAt: new Date(0) }, plainKey, HttpStatus.UNAUTHORIZED],
        ['thiếu scope', { scopes: [] }, plainKey, HttpStatus.FORBIDDEN],
    ])('từ chối: %s', async (_label, data, key, status) => {
        const { service, repository } = setup(data);
        await expect(authenticate(service, key)).rejects.toMatchObject({ status });
        expect(repository.markUsed).not.toHaveBeenCalled();
    });

    it('trả 429 khi gọi quá giới hạn', async () => {
        const { service } = setup({}, false);
        await expect(authenticate(service)).rejects.toMatchObject({
            status: HttpStatus.TOO_MANY_REQUESTS,
        });
    });

    it('báo key đã nhận ra cả khi sau đó bị chặn, để biết request 429/403 là của máy nào', async () => {
        const { service } = setup({}, false);
        const onIdentified = jest.fn();
        await expect(
            service.authenticate(plainKey, ApiKeyScope.SYNC_READ, null, onIdentified),
        ).rejects.toMatchObject({ status: HttpStatus.TOO_MANY_REQUESTS });
        expect(onIdentified).toHaveBeenCalledWith(expect.objectContaining({ prefix }));
    });

    it('không báo gì khi key sai', async () => {
        const { service } = setup();
        const onIdentified = jest.fn();
        await expect(
            service.authenticate('dcs_live_sai', ApiKeyScope.SYNC_READ, null, onIdentified),
        ).rejects.toMatchObject({ status: HttpStatus.UNAUTHORIZED });
        expect(onIdentified).not.toHaveBeenCalled();
    });
});

describe('ApiKeysService.create', () => {
    it('trả key gốc một lần nhưng chỉ lưu hash', async () => {
        const { service, repository } = setup();
        const created = await service.create({ name: 'Máy shop' }, 'user-1');

        const saved = repository.save.mock.calls[0][0];
        expect(saved.keyHash).toBe(hashApiKey(created.key));
        expect(JSON.stringify(saved)).not.toContain(created.key);
        expect(created).not.toHaveProperty('keyHash');
    });

    it('mặc định chỉ đọc, quyền ghi phải chọn riêng', async () => {
        const { service, repository } = setup();
        await service.create({ name: 'a' }, 'user-1');
        await service.create({ name: 'b', canWrite: true }, 'user-1');
        expect(repository.save.mock.calls.map(([key]) => key.scopes)).toEqual([
            [ApiKeyScope.SYNC_READ],
            [ApiKeyScope.SYNC_READ, ApiKeyScope.SYNC_WRITE],
        ]);
    });

    it('từ chối ngày hết hạn trong quá khứ', async () => {
        const { service } = setup();
        await expect(
            service.create({ name: 'x', expiresAt: '2020-01-01T00:00:00Z' }, 'user-1'),
        ).rejects.toMatchObject({ status: HttpStatus.BAD_REQUEST });
    });
});
