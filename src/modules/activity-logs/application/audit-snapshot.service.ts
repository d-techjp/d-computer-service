import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { AuditSnapshot } from './audit-diff';
import { AUDIT_SUBJECTS } from './audit-subjects';

/**
 * Chụp trạng thái một đối tượng cho `ActivityLogInterceptor`. Đọc thẳng qua `DataSource`
 * (không import module nghiệp vụ nào) nên không tạo vòng phụ thuộc với các module đang
 * được ghi log.
 */
@Injectable()
export class AuditSnapshotService {
    private readonly logger = new Logger(AuditSnapshotService.name);

    constructor(private readonly dataSource: DataSource) {}

    isSingleton(subject: string): boolean {
        return AUDIT_SUBJECTS[subject]?.singleton === true;
    }

    /** Không bao giờ ném lỗi: chụp hỏng thì log thiếu tên/diff, request chính vẫn chạy. */
    async capture(subject: string, id: string | null): Promise<AuditSnapshot | null> {
        const config = AUDIT_SUBJECTS[subject];
        if (!config) return null;

        try {
            return await config.load(this.dataSource.manager, id);
        } catch (error) {
            this.logger.warn(
                `Không chụp được ${subject}/${id ?? '-'}: ${error instanceof Error ? error.message : String(error)}`,
            );
            return null;
        }
    }
}
