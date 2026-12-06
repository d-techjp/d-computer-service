import { ApiProperty } from '@nestjs/swagger';
import { Column, Entity, Index, OneToMany } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';
import { AttributeValue } from './attribute-value.entity';

/**
 * Thuộc tính lọc dùng chung toàn hệ thống (kiểu "searchable attribute" của SFCC):
 * định nghĩa MỘT lần rồi nhiều danh mục cùng dùng — "Socket" của CPU, mainboard và
 * tản nhiệt là cùng một thuộc tính, nên sau này lọc tương thích chỉ cần so value id.
 * Danh mục nào hiện thuộc tính nào làm bộ lọc thì nằm ở `CategoryRefinement`.
 */
@Entity('attributes')
export class ProductAttribute extends BaseEntity {
    @ApiProperty({ example: 'socket', description: 'Mã máy đọc, a–z 0–9 _ (duy nhất)' })
    @Index('uq_attributes_code', { unique: true })
    @Column({ type: 'varchar', length: 50 })
    code: string;

    @ApiProperty({ example: 'Socket' })
    @Column({ type: 'varchar', length: 100 })
    name: string;

    @ApiProperty({
        default: false,
        description: 'true = một sản phẩm mang được nhiều giá trị (mainboard hỗ trợ DDR4 + DDR5)',
    })
    @Column({ type: 'boolean', default: false })
    allowMultiple: boolean;

    @ApiProperty({ default: 0 })
    @Column({ type: 'int', default: 0 })
    position: number;

    @ApiProperty({ type: () => [AttributeValue] })
    @OneToMany(() => AttributeValue, (value) => value.attribute)
    values: AttributeValue[];
}
