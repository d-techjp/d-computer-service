import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { lastValueFrom, of, throwError } from 'rxjs';
import type { ActivityLogsService } from '../../modules/activity-logs/activity-logs.service';
import type { AuditSnapshot } from '../../modules/activity-logs/application/audit-diff';
import type { AuditSnapshotService } from '../../modules/activity-logs/application/audit-snapshot.service';
import type { CreateActivityLogDto } from '../../modules/activity-logs/dto/create-activity-log.dto';
import { ActivityAction } from '../../modules/activity-logs/enums/activity-action.enum';
import { ACTIVITY_LOG_KEY, type ActivityLogMetadata } from '../decorators/activity-log.decorator';
import { ActivityLogInterceptor } from './activity-log.interceptor';

const snapshot = (name: string, values: AuditSnapshot['values']): AuditSnapshot => ({
    name,
    values,
});

/** Chờ các lời gọi `void this.write(...)` chạy xong. */
const flush = () => new Promise((resolve) => setImmediate(resolve));

function setup(metadata: ActivityLogMetadata, request: Record<string, unknown>) {
    // Gắn metadata lên một hàm rời, đúng thứ `Reflector` đọc qua `context.getHandler()`
    const handler = (): void => undefined;
    Reflect.defineMetadata(ACTIVITY_LOG_KEY, metadata, handler);
    const recorded: CreateActivityLogDto[] = [];
    const capture = jest.fn<Promise<AuditSnapshot | null>, [string, string | null]>();
    const interceptor = new ActivityLogInterceptor(
        new Reflector(),
        {
            record: (dto: CreateActivityLogDto) => {
                recorded.push(dto);
                return Promise.resolve();
            },
        } as unknown as ActivityLogsService,
        { capture, isSingleton: () => false } as unknown as AuditSnapshotService,
    );
    const context = {
        getType: () => 'http',
        getHandler: () => handler,
        getClass: () => Object,
        switchToHttp: () => ({
            getRequest: () => ({ method: 'PATCH', headers: {}, params: {}, ...request }),
            getResponse: () => ({ statusCode: 200 }),
        }),
    } as unknown as ExecutionContext;

    const run = async (handler: CallHandler) => {
        await lastValueFrom(interceptor.intercept(context, handler)).catch(() => undefined);
        await flush();
        return recorded[0];
    };
    return { capture, run };
}

describe('ActivityLogInterceptor', () => {
    it('sửa: chụp trước/sau, ghi tên đối tượng và các trường đã đổi', async () => {
        const { capture, run } = setup(
            { action: ActivityAction.UPDATE, resource: 'product_variant' },
            { params: { id: 'variant-1' }, body: { price: 165000 } },
        );
        capture
            .mockResolvedValueOnce(snapshot('PC D-19 (SKU-1)', { price: 170000, stock: 6 }))
            .mockResolvedValueOnce(snapshot('PC D-19 (SKU-1)', { price: 165000, stock: 6 }));

        const log = await run({ handle: () => of({ id: 'variant-1' }) });

        expect(log).toMatchObject({
            resourceId: 'variant-1',
            resourceName: 'PC D-19 (SKU-1)',
            changes: [{ field: 'price', before: 170000, after: 165000 }],
        });
    });

    it('tạo mới: `:id` là của đối tượng cha, đối tượng của log là bản ghi trong response', async () => {
        const { capture, run } = setup(
            { action: ActivityAction.CREATE, resource: 'product_variant' },
            { params: { id: 'product-1' } },
        );
        capture.mockResolvedValueOnce(snapshot('PC D-19 (SKU-2)', { price: 1 }));

        const log = await run({ handle: () => of({ id: 'variant-2' }) });

        expect(capture).toHaveBeenCalledTimes(1);
        expect(capture).toHaveBeenCalledWith('product_variant', 'variant-2');
        expect(log).toMatchObject({
            resourceId: 'variant-2',
            resourceName: 'PC D-19 (SKU-2)',
            changes: null,
        });
    });

    it('xoá: lấy tên từ ảnh chụp trước đó, không chụp lại sau khi xoá', async () => {
        const { capture, run } = setup(
            { action: ActivityAction.DELETE, resource: 'brand' },
            { params: { id: 'brand-1' } },
        );
        capture.mockResolvedValueOnce(snapshot('ASUS', { name: 'ASUS' }));

        const log = await run({ handle: () => of(undefined) });

        expect(capture).toHaveBeenCalledTimes(1);
        expect(log).toMatchObject({ resourceId: 'brand-1', resourceName: 'ASUS', changes: null });
    });

    it('`subjectIdBody`: chụp đối tượng theo id trong body (nhập kho theo biến thể)', async () => {
        const { capture, run } = setup(
            {
                action: ActivityAction.CREATE,
                resource: 'inventory_import',
                subjectIdBody: 'variantId',
            },
            { body: { variantId: 'variant-1', quantity: 3 } },
        );
        capture
            .mockResolvedValueOnce(snapshot('RAM (SKU-9)', { stock: 2 }))
            .mockResolvedValueOnce(snapshot('RAM (SKU-9)', { stock: 5 }));

        const log = await run({ handle: () => of({ id: 'transaction-1' }) });

        expect(capture).toHaveBeenNthCalledWith(1, 'inventory_import', 'variant-1');
        expect(log).toMatchObject({
            resourceId: 'transaction-1',
            resourceName: 'RAM (SKU-9)',
            changes: [{ field: 'stock', before: 2, after: 5 }],
        });
    });

    it('thất bại: vẫn ghi tên đối tượng, không có changes', async () => {
        const { capture, run } = setup(
            { action: ActivityAction.UPDATE, resource: 'order' },
            { params: { id: 'order-1' } },
        );
        capture.mockResolvedValueOnce(snapshot('DC-0001', { status: 'pending' }));

        const log = await run({ handle: () => throwError(() => new Error('Không hợp lệ')) });

        expect(log).toMatchObject({
            status: 'failed',
            resourceName: 'DC-0001',
            changes: null,
            metadata: { error: 'Không hợp lệ' },
        });
    });
});
