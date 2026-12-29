import { type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { ApiKeysService } from '../application/api-keys.service';
import { ApiKeyScope } from '../enums/api-key.enum';
import { ApiKeyGuard, type RequestWithApiKey } from './api-key.guard';

// Spec chỉ cần `authenticate` giả; module thật kéo theo Redis / TypeORM
jest.mock('../application/api-keys.service', () => ({ ApiKeysService: class {} }));

const SCOPE = ApiKeyScope.SYNC_READ;

function setup(scope: ApiKeyScope | undefined, header?: string) {
    const authenticate = jest.fn(
        (
            _key: string | undefined,
            _scope: ApiKeyScope,
            _ip: string | null,
            onIdentified?: (apiKey: { prefix: string }) => void,
        ) => {
            onIdentified?.({ prefix: 'dck_abc' });
            return Promise.resolve({ id: 'key-1' });
        },
    );
    const request = { ip: '1.2.3.4', get: () => header } as unknown as RequestWithApiKey;
    const guard = new ApiKeyGuard(
        { getAllAndOverride: () => scope } as unknown as Reflector,
        { authenticate } as unknown as ApiKeysService,
    );
    const context = {
        getHandler: () => undefined,
        getClass: () => undefined,
        switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    return { run: () => guard.canActivate(context), authenticate, request };
}

describe('ApiKeyGuard', () => {
    it('key hợp lệ thì gắn id và prefix của key vào request', async () => {
        const { run, authenticate, request } = setup(SCOPE, '  dck_abc.secret ');

        await expect(run()).resolves.toBe(true);
        expect(authenticate).toHaveBeenCalledWith(
            'dck_abc.secret',
            SCOPE,
            '1.2.3.4',
            expect.any(Function),
        );
        expect(request).toMatchObject({ apiKeyId: 'key-1', apiKeyPrefix: 'dck_abc' });
    });

    it('gắn guard mà quên khai scope thì chặn, không xác thực', async () => {
        const { run, authenticate } = setup(undefined, 'dck_abc.secret');

        await expect(run()).resolves.toBe(false);
        expect(authenticate).not.toHaveBeenCalled();
    });

    it('key bị từ chối sau khi nhận ra thì vẫn giữ prefix để ghi log, không gắn id', async () => {
        const { run, authenticate, request } = setup(SCOPE, 'dck_abc.revoked');
        authenticate.mockImplementation((_key, _scope, _ip, onIdentified) => {
            onIdentified?.({ prefix: 'dck_abc' });
            return Promise.reject(new UnauthorizedException('API key đã bị thu hồi'));
        });

        await expect(run()).rejects.toBeInstanceOf(UnauthorizedException);
        expect(request.apiKeyPrefix).toBe('dck_abc');
        expect(request.apiKeyId).toBeUndefined();
    });
});
