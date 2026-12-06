import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Column, Entity, Index, JoinColumn, ManyToOne, OneToMany } from 'typeorm';
import { SoftDeletableEntity } from '../../../common/entities/base.entity';
import { ColumnNumericTransformer } from '../../../common/transformers/numeric.transformer';
import { User } from '../../users/entities/user.entity';
import { PcBuildItem } from './pc-build-item.entity';

const money = () =>
    ({
        type: 'numeric',
        precision: 14,
        scale: 2,
        default: 0,
        transformer: new ColumnNumericTransformer(),
    }) as const;

/**
 * Một cấu hình Build PC soạn tại quầy cho từng khách: N linh kiện + phí lắp ráp.
 * Chỉ dùng trong admin (báo giá / 請求書). Một cấu hình lên được nhiều đơn (DT-6):
 * đơn trỏ về cấu hình qua `orders.pc_build_id`.
 *
 * `partsTotal`/`total` là số đã tính lúc lưu (từ đơn giá snapshot), lưu sẵn để
 * danh sách sắp xếp/lọc theo tổng tiền mà không phải join cộng từng dòng.
 */
@Entity('pc_builds')
@Index('uq_pc_builds_code', ['code'], { unique: true })
@Index('idx_pc_builds_created_at', ['createdAt'])
export class PcBuild extends SoftDeletableEntity {
    @ApiProperty({ example: 'DC-20261206-0001', description: 'Số 請求書, server sinh' })
    @Column({ type: 'varchar', length: 30 })
    code: string;

    @ApiProperty({ example: 'Gaming i5 + RX6700XT' })
    @Column({ type: 'varchar', length: 150 })
    name: string;

    @ApiPropertyOptional({ format: 'uuid', nullable: true, description: 'Khách có tài khoản' })
    @Column({ type: 'uuid', nullable: true })
    customerId: string | null;

    @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
    @JoinColumn({ name: 'customer_id' })
    customer?: User | null;

    @ApiProperty({
        example: 'Rampo',
        description: 'Tên in trên 請求書 (khách vãng lai nhập tay)',
    })
    @Column({ type: 'varchar', length: 150, default: '' })
    customerName: string;

    @ApiProperty({ example: '090-1234-5678' })
    @Column({ type: 'varchar', length: 30, default: '' })
    customerPhone: string;

    @ApiProperty({ example: 'HYOGO-AKASHI' })
    @Column({ type: 'varchar', length: 500, default: '' })
    customerAddress: string;

    @ApiProperty({
        example: 5000,
        description: 'Phí lắp ráp (JPY, đã gồm thuế), nhân viên nhập tay',
    })
    @Column(money())
    assemblyFee: number;

    @ApiProperty({ example: 130500, description: 'Tổng linh kiện theo đơn giá snapshot' })
    @Column(money())
    partsTotal: number;

    @ApiProperty({ example: 135500, description: 'partsTotal + assemblyFee (税込)' })
    @Column(money())
    total: number;

    @ApiPropertyOptional({ nullable: true })
    @Column({ type: 'text', nullable: true })
    note: string | null;

    @ApiPropertyOptional({ format: 'uuid', nullable: true })
    @Column({ type: 'uuid', nullable: true })
    createdById: string | null;

    @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
    @JoinColumn({ name: 'created_by_id' })
    createdBy?: User | null;

    @ApiPropertyOptional({ format: 'uuid', nullable: true })
    @Column({ type: 'uuid', nullable: true })
    updatedById: string | null;

    @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
    @JoinColumn({ name: 'updated_by_id' })
    updatedBy?: User | null;

    @ApiProperty({ type: () => [PcBuildItem] })
    @OneToMany(() => PcBuildItem, (item) => item.pcBuild, { cascade: ['insert'] })
    items: PcBuildItem[];
}
