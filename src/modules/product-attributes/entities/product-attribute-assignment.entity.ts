import { Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Product } from '../../products/entities/product.entity';
import { AttributeValue } from './attribute-value.entity';

/**
 * Sản phẩm mang giá trị thuộc tính nào. Gắn ở cấp sản phẩm (không phải biến thể):
 * Socket/Dòng CPU là của cả sản phẩm; thứ khác nhau giữa các biến thể đã có option.
 */
@Entity('product_attribute_assignments')
@Index('idx_product_attribute_assignments_value', ['attributeValueId'])
export class ProductAttributeAssignment {
    @PrimaryColumn({ type: 'uuid' })
    productId: string;

    @PrimaryColumn({ type: 'uuid' })
    attributeValueId: string;

    @ManyToOne(() => Product, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'product_id' })
    product: Product;

    @ManyToOne(() => AttributeValue, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'attribute_value_id' })
    attributeValue: AttributeValue;
}
