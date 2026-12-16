import { Exclude } from 'class-transformer';
import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';
import { User } from '../../users/entities/user.entity';
import type { ApiKeyScope } from '../enums/api-key.enum';

/**
 * Khoá cho máy (không phải người) gọi API. Không dùng tài khoản user vì mỗi user
 * chỉ có một phiên: máy shop đăng nhập là nhân viên đang dùng tài khoản đó bị đá ra.
 */
@Entity('api_keys')
export class ApiKey extends BaseEntity {
    @Column({ type: 'varchar', length: 100 })
    name: string;

    /** Đoạn đầu của key, đủ để nhận ra key nào trên trang quản trị. */
    @Column({ type: 'varchar', length: 24 })
    prefix: string;

    /** SHA-256 của key. Key gốc chỉ trả về một lần lúc tạo, không lưu ở đâu cả. */
    @Exclude()
    @Index('uq_api_keys_key_hash', { unique: true })
    @Column({ type: 'char', length: 64, select: false })
    keyHash: string;

    @Column({ type: 'text', array: true })
    scopes: ApiKeyScope[];

    @Column({ type: 'timestamptz', nullable: true })
    expiresAt: Date | null;

    @Column({ type: 'timestamptz', nullable: true })
    revokedAt: Date | null;

    @Column({ type: 'timestamptz', nullable: true })
    lastUsedAt: Date | null;

    @Column({ type: 'varchar', length: 64, nullable: true })
    lastUsedIp: string | null;

    @Column({ type: 'uuid', nullable: true })
    createdById: string | null;

    @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
    @JoinColumn({ name: 'created_by_id' })
    createdBy: User | null;
}
