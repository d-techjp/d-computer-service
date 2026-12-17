import {
    Column,
    CreateDateColumn,
    Entity,
    Index,
    JoinColumn,
    ManyToOne,
    PrimaryGeneratedColumn,
} from 'typeorm';
import { ApiKey } from '../../api-keys/entities/api-key.entity';

/**
 * Một lệnh ghi từ máy shop, lưu cùng transaction với dữ liệu nó tạo ra: có dòng này
 * nghĩa là lệnh đã chạy xong, gửi lại thì chỉ trả `response` cũ.
 */
@Entity('sync_writes')
@Index('uq_sync_writes_key', ['apiKeyId', 'idempotencyKey'], { unique: true })
export class SyncWrite {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ type: 'uuid' })
    apiKeyId: string;

    @ManyToOne(() => ApiKey, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'api_key_id' })
    apiKey: ApiKey;

    @Column({ type: 'varchar', length: 100 })
    idempotencyKey: string;

    /** Phát hiện máy khách dùng lại mã cho nội dung khác. */
    @Column({ type: 'char', length: 64 })
    requestHash: string;

    @Column({ type: 'jsonb', nullable: true })
    response: object | null;

    @CreateDateColumn({ type: 'timestamptz' })
    createdAt: Date;
}
