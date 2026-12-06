import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Column, Entity, Index, JoinColumn, ManyToOne, OneToMany } from 'typeorm';
import { SoftDeletableEntity } from '../../../common/entities/base.entity';
import { Product } from '../../products/entities/product.entity';

@Entity('categories')
export class Category extends SoftDeletableEntity {
    @ApiProperty({ example: 'Laptop' })
    @Column({ type: 'varchar', length: 150 })
    name: string;

    @ApiProperty({ example: 'laptop' })
    @Index('uq_categories_slug', { unique: true, where: '"deleted_at" IS NULL' })
    @Column({ type: 'varchar', length: 180 })
    slug: string;

    @ApiPropertyOptional({
        example: 'MOU',
        description: 'Mã 2–5 ký tự ghép vào SKU chuẩn `{DANH MỤC}-{HÃNG}-{SỐ}`',
    })
    @Index('uq_categories_sku_code', {
        unique: true,
        where: '"sku_code" IS NOT NULL AND "deleted_at" IS NULL',
    })
    @Column({ type: 'varchar', length: 5, nullable: true })
    skuCode: string | null;

    @ApiPropertyOptional()
    @Column({ type: 'text', nullable: true })
    description: string | null;

    @ApiPropertyOptional()
    @Column({ type: 'varchar', length: 500, nullable: true })
    imageUrl: string | null;

    @ApiPropertyOptional({ description: 'Danh mục cha — null nếu là danh mục gốc' })
    @Column({ type: 'uuid', nullable: true })
    parentId: string | null;

    @ManyToOne(() => Category, (category) => category.children, {
        onDelete: 'SET NULL',
        nullable: true,
    })
    @JoinColumn({ name: 'parent_id' })
    parent: Category | null;

    @OneToMany(() => Category, (category) => category.parent)
    children: Category[];

    @ApiProperty({ default: 0 })
    @Column({ type: 'int', default: 0 })
    sortOrder: number;

    @ApiProperty({ default: true })
    @Column({ type: 'boolean', default: true })
    isActive: boolean;

    @OneToMany(() => Product, (product) => product.category)
    products: Product[];

    /**
     * Số sản phẩm (chưa xoá) thuộc TRỰC TIẾP danh mục này — không gồm danh mục
     * con. Transient: không phải cột DB, chỉ được gắn ở `GET /categories` và
     * `GET /admin/categories` (danh sách phân trang) trong
     * `TypeOrmCategoriesRepository.search()`; không có ở chi tiết hay cây danh mục.
     */
    @ApiPropertyOptional({
        default: 0,
        description: 'Số sản phẩm chưa xoá thuộc trực tiếp danh mục này — chỉ có ở danh sách',
    })
    productCount?: number;
}
