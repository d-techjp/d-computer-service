import { HttpStatus } from '@nestjs/common';
import type { SyncWriteRepository, SyncWriteRequest } from '../domain/sync-write.repository';
import type { SyncWrite } from '../entities/sync-write.entity';
import { SyncWriteExecutor } from './sync-write-executor';

const CALLER = { apiKeyId: 'key-1', idempotencyKey: 'lenh-0001' };
const DUPLICATE = new Error('duplicate key');

/** Kho lưu giả: giữ lệnh đã chạy xong, ném lỗi trùng mã `conflicts` lần đầu. */
const setup = (conflicts = 0) => {
    const saved = new Map<string, SyncWrite>();
    let remaining = conflicts;
    const repository = {
        findWrite: (_apiKeyId: string, key: string) => Promise.resolve(saved.get(key) ?? null),
        runOnce: async (request: SyncWriteRequest, work: (uow: unknown) => Promise<object>) => {
            if (remaining > 0) {
                remaining -= 1;
                throw DUPLICATE;
            }
            const write = { ...request, response: await work({}) } as SyncWrite;
            saved.set(request.idempotencyKey, write);
            return write;
        },
        isUniqueViolation: (error: unknown) => error === DUPLICATE,
    };
    const work = jest.fn(() => Promise.resolve({ ok: true }));
    const prepare = jest.fn(() => Promise.resolve(work));
    const executor = new SyncWriteExecutor(repository as unknown as SyncWriteRepository);
    return { executor, work, prepare };
};

describe('SyncWriteExecutor', () => {
    it('gửi lại cùng mã thì trả kết quả cũ, không chạy lần hai', async () => {
        const { executor, work, prepare } = setup();
        const first = await executor.execute(CALLER, { a: 1 }, prepare);
        expect(await executor.execute(CALLER, { a: 1 }, prepare)).toEqual(first);
        expect(work).toHaveBeenCalledTimes(1);
    });

    it('cùng mã nhưng khác nội dung thì 422', async () => {
        const { executor, prepare } = setup();
        await executor.execute(CALLER, { a: 1 }, prepare);
        await expect(executor.execute(CALLER, { a: 2 }, prepare)).rejects.toMatchObject({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
        });
    });

    it('dựng lại dữ liệu khi SKU vừa bị lấy mất, quá 3 lần thì báo lỗi', async () => {
        const recovered = setup(2);
        await recovered.executor.execute(CALLER, {}, recovered.prepare);
        expect(recovered.prepare).toHaveBeenCalledTimes(3);

        const exhausted = setup(3);
        await expect(exhausted.executor.execute(CALLER, {}, exhausted.prepare)).rejects.toBe(
            DUPLICATE,
        );
    });

    it.each([undefined, 'ngan', 'có dấu cách'])('từ chối mã: %s', async (idempotencyKey) => {
        const { executor, prepare } = setup();
        await expect(
            executor.execute({ ...CALLER, idempotencyKey }, {}, prepare),
        ).rejects.toMatchObject({ status: HttpStatus.BAD_REQUEST });
    });
});
