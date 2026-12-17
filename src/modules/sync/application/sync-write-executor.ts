import { createHash } from 'node:crypto';
import { BadRequestException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import {
    SyncWriteRepository,
    type SyncWriteRequest,
    type SyncWriteUnitOfWork,
} from '../domain/sync-write.repository';
import type { SyncWrite } from '../entities/sync-write.entity';

export const IDEMPOTENCY_HEADER = 'Idempotency-Key';

const IDEMPOTENCY_KEY_PATTERN = /^[\w-]{8,100}$/;
const MAX_ATTEMPTS = 3;

export interface SyncCaller {
    apiKeyId: string;
    idempotencyKey: string | undefined;
}

type Work<T> = (uow: SyncWriteUnitOfWork) => Promise<T>;

/** Bảo đảm mỗi `Idempotency-Key` chỉ ghi dữ liệu đúng một lần, gửi lại thì trả kết quả cũ. */
@Injectable()
export class SyncWriteExecutor {
    constructor(private readonly repository: SyncWriteRepository) {}

    /**
     * `prepare` kiểm tra và dựng dữ liệu ngoài transaction. Bị gọi lại khi mã vừa cấp
     * (SKU, slug) bị nhân viên lấy mất đúng lúc đó, nên phải an toàn khi chạy nhiều lần.
     */
    async execute<T extends object>(
        caller: SyncCaller,
        payload: unknown,
        prepare: () => Promise<Work<T>>,
    ): Promise<T> {
        const request = this.toRequest(caller, payload);
        const done = await this.repository.findWrite(request.apiKeyId, request.idempotencyKey);
        if (done) return this.replay<T>(done, request);

        for (let attempt = 1; ; attempt += 1) {
            const work = await prepare();
            try {
                return this.replay<T>(await this.repository.runOnce(request, work), request);
            } catch (error) {
                if (attempt >= MAX_ATTEMPTS || !this.repository.isUniqueViolation(error)) {
                    throw error;
                }
            }
        }
    }

    private toRequest({ apiKeyId, idempotencyKey }: SyncCaller, payload: unknown) {
        if (!idempotencyKey || !IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)) {
            throw new BadRequestException(
                `Thiếu hoặc sai header ${IDEMPOTENCY_HEADER}: 8–100 ký tự chữ, số, gạch ngang`,
            );
        }
        const requestHash = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
        return { apiKeyId, idempotencyKey, requestHash };
    }

    private replay<T extends object>(write: SyncWrite, request: SyncWriteRequest): T {
        if (write.requestHash !== request.requestHash) {
            throw new UnprocessableEntityException(
                `${IDEMPOTENCY_HEADER} này đã dùng cho nội dung khác — lệnh mới phải có mã mới`,
            );
        }
        return write.response as T;
    }
}
