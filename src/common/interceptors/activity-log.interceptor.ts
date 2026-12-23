import {
    type CallHandler,
    type ExecutionContext,
    Injectable,
    type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { catchError, from, mergeMap, tap, throwError, type Observable } from 'rxjs';
import { ActivityLogsService } from '../../modules/activity-logs/activity-logs.service';
import {
    diffSnapshots,
    type AuditSnapshot,
} from '../../modules/activity-logs/application/audit-diff';
import { AuditSnapshotService } from '../../modules/activity-logs/application/audit-snapshot.service';
import {
    ActivityAction,
    ActivityStatus,
} from '../../modules/activity-logs/enums/activity-action.enum';
import {
    ACTIVITY_LOG_KEY,
    ACTIVITY_LOG_SKIP_KEY,
    type ActivityLogMetadata,
} from '../decorators/activity-log.decorator';
import type { RequestWithUser } from '../interfaces/authenticated-user.interface';
import { buildLogMetadata, extractResponseId } from './activity-log-metadata.util';

/**
 * Thao tác sinh ra bản ghi mới: `:id` trên route (nếu có) là của đối tượng CHA
 * (`POST /products/:id/variants`, `POST /pc-builds/:id/order`), đối tượng của log là
 * bản ghi trong response.
 */
const CREATION_ACTIONS: string[] = [
    ActivityAction.CREATE,
    ActivityAction.ORDER_PLACED,
    ActivityAction.REGISTER,
];

/** Những gì đã biết về đối tượng trước khi handler chạy. */
interface AuditTarget {
    subject: string;
    /** Id lấy được từ request (route param / body); null với thao tác tạo mới. */
    requestId: string | null;
    /** Có `subject`/`subjectIdBody` chỉ định riêng → đối tượng chụp không phải bản ghi trong response. */
    pinned: boolean;
    before: AuditSnapshot | null;
}

/**
 * Tự động ghi activity log cho các handler được đánh dấu `@LogActivity(...)`.
 * Handler không có metadata sẽ được bỏ qua để tránh làm ngập bảng log.
 *
 * Với đối tượng có khai trong `AUDIT_SUBJECTS`, interceptor chụp nó TRƯỚC và SAU khi
 * handler chạy rồi so hai ảnh: log có tên đối tượng (`resourceName`) và các trường
 * "cũ → mới" (`changes`) mà service nghiệp vụ không phải tự ghi. Giá trị "sau" đọc lại
 * từ DB khi handler đã commit, nên là giá trị thật chứ không phải thứ client gửi lên.
 */
@Injectable()
export class ActivityLogInterceptor implements NestInterceptor {
    constructor(
        private readonly reflector: Reflector,
        private readonly activityLogsService: ActivityLogsService,
        private readonly auditSnapshots: AuditSnapshotService,
    ) {}

    intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
        if (context.getType() !== 'http') return next.handle();

        const skip = this.reflector.getAllAndOverride<boolean>(ACTIVITY_LOG_SKIP_KEY, [
            context.getHandler(),
            context.getClass(),
        ]);
        const metadata = this.reflector.get<ActivityLogMetadata | undefined>(
            ACTIVITY_LOG_KEY,
            context.getHandler(),
        );
        if (skip || !metadata) return next.handle();

        const request = context.switchToHttp().getRequest<RequestWithUser>();
        const startedAt = Date.now();

        return from(this.resolveTarget(request, metadata)).pipe(
            mergeMap((target) =>
                next.handle().pipe(
                    tap((payload) => {
                        void this.writeSuccess(
                            context,
                            request,
                            metadata,
                            startedAt,
                            target,
                            payload,
                        );
                    }),
                    catchError((error: unknown) => {
                        void this.write(context, request, metadata, startedAt, {
                            status: ActivityStatus.FAILED,
                            resourceId: target.requestId,
                            resourceName: target.before?.name ?? null,
                            extra: {
                                error: error instanceof Error ? error.message : String(error),
                            },
                        });
                        return throwError(() => error);
                    }),
                ),
            ),
        );
    }

    private async resolveTarget(
        request: RequestWithUser,
        metadata: ActivityLogMetadata,
    ): Promise<AuditTarget> {
        const subject = metadata.subject ?? metadata.resource;
        const params = request.params as Record<string, string> | undefined;
        const body = request.body as Record<string, unknown> | undefined;
        const bodyId = metadata.subjectIdBody ? body?.[metadata.subjectIdBody] : undefined;
        const pinned = Boolean(metadata.subject ?? metadata.subjectIdBody);

        let requestId: string | null = params?.[metadata.resourceIdParam ?? 'id'] ?? null;
        if (typeof bodyId === 'string') requestId = bodyId;
        else if (!pinned && CREATION_ACTIONS.includes(metadata.action)) requestId = null;

        const before =
            requestId || this.auditSnapshots.isSingleton(subject)
                ? await this.auditSnapshots.capture(subject, requestId)
                : null;
        return { subject, requestId, pinned, before };
    }

    private async writeSuccess(
        context: ExecutionContext,
        request: RequestWithUser,
        metadata: ActivityLogMetadata,
        startedAt: number,
        target: AuditTarget,
        payload: unknown,
    ): Promise<void> {
        const responseId = extractResponseId(payload);
        const subjectId = target.requestId ?? responseId;
        // Xoá xong thì không còn gì để so; tên lấy từ ảnh chụp trước đó
        const after =
            String(metadata.action) === String(ActivityAction.DELETE)
                ? null
                : await this.auditSnapshots.capture(target.subject, subjectId);
        const changes = target.before && after ? diffSnapshots(target.before, after) : [];
        const params = request.params as Record<string, string> | undefined;

        await this.write(context, request, metadata, startedAt, {
            status: ActivityStatus.SUCCESS,
            // Route sửa hàng loạt/nhập kho (`pinned`) vẫn gắn log vào bản ghi của response nếu có
            resourceId:
                (target.pinned ? (responseId ?? target.requestId) : subjectId) ??
                params?.[metadata.resourceIdParam ?? 'id'] ??
                null,
            resourceName: after?.name ?? target.before?.name ?? null,
            changes: changes.length > 0 ? changes : null,
            extra: { responseId, ownerId: after?.ownerId ?? target.before?.ownerId },
        });
    }

    private write(
        context: ExecutionContext,
        request: RequestWithUser,
        metadata: ActivityLogMetadata,
        startedAt: number,
        result: {
            status: ActivityStatus;
            resourceId: string | null;
            resourceName: string | null;
            changes?: ReturnType<typeof diffSnapshots> | null;
            extra: Record<string, unknown>;
        },
    ): Promise<void> {
        const response = context.switchToHttp().getResponse<Response>();

        return this.activityLogsService.record({
            userId: request.user?.id ?? null,
            email: request.user?.email ?? null,
            action: metadata.action,
            resource: metadata.resource,
            resourceId: result.resourceId,
            resourceName: result.resourceName,
            changes: result.changes ?? null,
            status: result.status,
            description: metadata.description ?? null,
            method: request.method,
            path: request.originalUrl?.slice(0, 500) ?? null,
            statusCode: result.status === ActivityStatus.SUCCESS ? response.statusCode : null,
            durationMs: Date.now() - startedAt,
            ipAddress: this.resolveIp(request),
            userAgent: request.headers['user-agent']?.slice(0, 500) ?? null,
            metadata: buildLogMetadata(request.body, result.extra),
        });
    }

    private resolveIp(request: RequestWithUser): string | null {
        const forwarded = request.headers['x-forwarded-for'];
        const value = Array.isArray(forwarded) ? forwarded[0] : forwarded;
        const ip = value?.split(',')[0]?.trim() ?? request.ip;
        return ip?.slice(0, 64) ?? null;
    }
}
