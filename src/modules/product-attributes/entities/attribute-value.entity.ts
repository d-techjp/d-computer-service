import { ApiProperty } from '@nestjs/swagger';
import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';
import { ProductAttribute } from './product-attribute.entity';

/**
 * Một giá trị chuẩn của thuộc tính. Admin chọn từ danh sách này thay vì gõ tự do —
 * lý do tồn tại của cả module: "LGA1700" và "LGA 1700" gõ tay thì không đếm/lọc được.
 */
@Entity('attribute_values')
@Index('uq_attribute_values_attribute_value', ['attributeId', 'value'], { unique: true })
export class AttributeValue extends BaseEntity {
    @ApiProperty({ format: 'uuid' })
    @Column({ type: 'uuid' })
    attributeId: string;

    @ManyToOne(() => ProductAttribute, (attribute) => attribute.values, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'attribute_id' })
    attribute: ProductAttribute;

    @ApiProperty({ example: 'LGA 1700' })
    @Column({ type: 'varchar', length: 100 })
    value: string;

    @ApiProperty({ default: 0, description: 'Thứ tự hiển thị trong bộ lọc (không theo ABC)' })
    @Column({ type: 'int', default: 0 })
    position: number;
}
