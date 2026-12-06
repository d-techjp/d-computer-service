import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';
import { Category } from '../../categories/entities/category.entity';
import { ProductAttribute } from './product-attribute.entity';

/**
 * Danh mục hiện thuộc tính nào làm bộ lọc, theo thứ tự nào. Chỉ lưu phần của
 * RIÊNG danh mục đó; phần thừa kế từ danh mục cha được tính lúc đọc
 * (`CategoryRefinementsService.effectiveFor`) để sửa cha là con theo ngay.
 */
@Entity('category_refinements')
@Index('uq_category_refinements_category_attribute', ['categoryId', 'attributeId'], {
    unique: true,
})
export class CategoryRefinement extends BaseEntity {
    @Column({ type: 'uuid' })
    categoryId: string;

    @ManyToOne(() => Category, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'category_id' })
    category: Category;

    @Column({ type: 'uuid' })
    attributeId: string;

    @ManyToOne(() => ProductAttribute, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'attribute_id' })
    attribute: ProductAttribute;

    @Column({ type: 'int', default: 0 })
    position: number;
}
