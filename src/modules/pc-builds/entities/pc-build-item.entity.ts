import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';
import { ColumnNumericTransformer } from '../../../common/transformers/numeric.transformer';
import { ProductVariant } from '../../products/entities/product-variant.entity';
import { PcBuildSlot } from '../enums/pc-build-slot.enum';
import { PcBuild } from './pc-build.entity';

/**
 * Một linh kiện trong cấu hình. Tên/SKU/đơn giá là SNAPSHOT lúc lưu: báo giá đã
 * đưa khách phải đọc lại được y nguyên kể cả khi giá đổi hay biến thể bị xoá
 * (`variantId` khi đó thành null, dòng vẫn còn để in lại).
 */
@Entity('pc_build_items')
@Index('idx_pc_build_items_build', ['pcBuildId'])
@Index('idx_pc_build_items_variant', ['variantId'])
export class PcBuildItem extends BaseEntity {
    @ApiProperty({ format: 'uuid' })
    @Column({ type: 'uuid' })
    pcBuildId: string;

    @ManyToOne(() => PcBuild, (build) => build.items, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'pc_build_id' })
    pcBuild: PcBuild;

    @ApiProperty({ enum: PcBuildSlot })
    @Column({ type: 'varchar', length: 20 })
    slot: PcBuildSlot;

    @ApiPropertyOptional({
        format: 'uuid',
        nullable: true,
        description: 'null = biến thể đã bị xoá',
    })
    @Column({ type: 'uuid', nullable: true })
    variantId: string | null;

    @ManyToOne(() => ProductVariant, { onDelete: 'SET NULL', nullable: true })
    @JoinColumn({ name: 'variant_id' })
    variant?: ProductVariant | null;

    @ApiProperty({ example: 'Intel Core i5-12400F' })
    @Column({ type: 'varchar', length: 255 })
    productName: string;

    @ApiProperty({ example: 'BOX', description: 'Rỗng khi trùng tên sản phẩm' })
    @Column({ type: 'varchar', length: 255, default: '' })
    variantName: string;

    @ApiProperty({ example: 'CPU-INT-0001' })
    @Column({ type: 'varchar', length: 100 })
    sku: string;

    @ApiProperty({ example: 20000, description: 'Đơn giá (税込) lúc lưu cấu hình' })
    @Column({
        type: 'numeric',
        precision: 14,
        scale: 2,
        transformer: new ColumnNumericTransformer(),
    })
    unitPrice: number;

    @ApiProperty({ example: 1 })
    @Column({ type: 'int', default: 1 })
    quantity: number;

    @ApiProperty({ default: 0 })
    @Column({ type: 'int', default: 0 })
    position: number;
}
