import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { Product } from '../../products/entities/product.entity';
import {
    type CategoryChainNode,
    ProductAttributesRepository,
} from '../domain/product-attributes.repository';
import { AttributeValue } from '../entities/attribute-value.entity';
import { CategoryRefinement } from '../entities/category-refinement.entity';
import { ProductAttributeAssignment } from '../entities/product-attribute-assignment.entity';
import { ProductAttribute } from '../entities/product-attribute.entity';

/** Giới hạn độ sâu khi leo cây danh mục — chặn vòng lặp nếu dữ liệu cha/con bị trỏ vòng */
const MAX_CATEGORY_DEPTH = 10;

@Injectable()
export class TypeOrmProductAttributesRepository extends ProductAttributesRepository {
    constructor(
        @InjectRepository(ProductAttribute)
        private readonly attributes: Repository<ProductAttribute>,
        @InjectRepository(AttributeValue) private readonly values: Repository<AttributeValue>,
        @InjectRepository(CategoryRefinement)
        private readonly refinements: Repository<CategoryRefinement>,
        @InjectRepository(ProductAttributeAssignment)
        private readonly assignments: Repository<ProductAttributeAssignment>,
        @InjectRepository(Product) private readonly products: Repository<Product>,
    ) {
        super();
    }

    findAll(): Promise<ProductAttribute[]> {
        return this.attributes.find({
            relations: { values: true },
            order: { position: 'ASC', name: 'ASC', values: { position: 'ASC', value: 'ASC' } },
        });
    }

    findById(id: string): Promise<ProductAttribute | null> {
        return this.attributes.findOne({
            where: { id },
            relations: { values: true },
            order: { values: { position: 'ASC', value: 'ASC' } },
        });
    }

    async createWithValues(
        data: Partial<ProductAttribute>,
        values: string[],
    ): Promise<ProductAttribute> {
        const id = await this.attributes.manager.transaction(async (manager) => {
            const saved = await manager.save(
                ProductAttribute,
                manager.create(ProductAttribute, data),
            );
            if (values.length > 0) {
                await manager.insert(
                    AttributeValue,
                    values.map((value, position) => ({ attributeId: saved.id, value, position })),
                );
            }
            return saved.id;
        });
        return (await this.findById(id)) as ProductAttribute;
    }

    saveAttribute(attribute: ProductAttribute): Promise<ProductAttribute> {
        // Bỏ `values` khi lưu: không có cascade, và giá trị có vòng đời riêng
        const { values: _ignored, ...columns } = attribute;
        return this.attributes.save(columns as ProductAttribute);
    }

    async deleteAttribute(id: string): Promise<void> {
        await this.attributes.delete(id);
    }

    findValue(attributeId: string, valueId: string): Promise<AttributeValue | null> {
        return this.values.findOneBy({ id: valueId, attributeId });
    }

    async nextValuePosition(attributeId: string): Promise<number> {
        const row = await this.values
            .createQueryBuilder('v')
            .select('MAX(v.position)', 'max')
            .where('v.attributeId = :attributeId', { attributeId })
            .getRawOne<{ max: string | null }>();
        return row?.max === null || row?.max === undefined ? 0 : Number(row.max) + 1;
    }

    saveValue(value: Partial<AttributeValue>): Promise<AttributeValue> {
        return this.values.save(value);
    }

    async deleteValue(id: string): Promise<void> {
        await this.values.delete(id);
    }

    async findCategoryChain(categoryId: string): Promise<CategoryChainNode[]> {
        const rows: CategoryChainNode[] = await this.attributes.query(
            `WITH RECURSIVE chain AS (
                SELECT c.id, c.name, c.parent_id, 0 AS depth
                FROM categories c WHERE c.id = $1 AND c.deleted_at IS NULL
                UNION ALL
                SELECT p.id, p.name, p.parent_id, chain.depth + 1
                FROM categories p JOIN chain ON p.id = chain.parent_id
                WHERE p.deleted_at IS NULL AND chain.depth < $2
            )
            SELECT id, name FROM chain ORDER BY depth DESC`,
            [categoryId, MAX_CATEGORY_DEPTH],
        );
        return rows;
    }

    findRefinements(categoryIds: string[]): Promise<CategoryRefinement[]> {
        if (categoryIds.length === 0) return Promise.resolve([]);
        return this.refinements.find({
            where: { categoryId: In(categoryIds) },
            relations: { attribute: { values: true } },
            order: {
                position: 'ASC',
                attribute: { values: { position: 'ASC', value: 'ASC' } },
            },
        });
    }

    async replaceRefinements(categoryId: string, attributeIds: string[]): Promise<void> {
        await this.refinements.manager.transaction(async (manager) => {
            await manager.delete(CategoryRefinement, { categoryId });
            if (attributeIds.length === 0) return;
            await manager.insert(
                CategoryRefinement,
                attributeIds.map((attributeId, position) => ({
                    categoryId,
                    attributeId,
                    position,
                })),
            );
        });
    }

    countAttributes(ids: string[]): Promise<number> {
        if (ids.length === 0) return Promise.resolve(0);
        return this.attributes.countBy({ id: In(ids) });
    }

    findValuesByIds(ids: string[]): Promise<AttributeValue[]> {
        if (ids.length === 0) return Promise.resolve([]);
        return this.values.find({ where: { id: In(ids) }, relations: { attribute: true } });
    }

    async findProductCategoryId(productId: string): Promise<string | null | undefined> {
        const product = await this.products.findOne({
            where: { id: productId, deletedAt: IsNull() },
            select: { id: true, categoryId: true },
        });
        return product ? product.categoryId : undefined;
    }

    async findProductValueIds(productId: string): Promise<string[]> {
        const rows = await this.assignments.find({
            where: { productId },
            select: { attributeValueId: true },
        });
        return rows.map((row) => row.attributeValueId);
    }

    async findValueIdsByAttributes(attributeIds: string[]): Promise<Map<string, string[]>> {
        const byProduct = new Map<string, string[]>();
        if (attributeIds.length === 0) return byProduct;
        const rows: { product_id: string; attribute_value_id: string }[] =
            await this.assignments.query(
                `SELECT a.product_id, a.attribute_value_id
                 FROM product_attribute_assignments a
                 JOIN attribute_values v ON v.id = a.attribute_value_id
                 WHERE v.attribute_id = ANY($1::uuid[])`,
                [attributeIds],
            );
        for (const row of rows) {
            const values = byProduct.get(row.product_id) ?? [];
            values.push(row.attribute_value_id);
            byProduct.set(row.product_id, values);
        }
        return byProduct;
    }

    async replaceProductValues(productId: string, valueIds: string[]): Promise<void> {
        await this.assignments.manager.transaction(async (manager) => {
            await manager.delete(ProductAttributeAssignment, { productId });
            if (valueIds.length === 0) return;
            await manager.insert(
                ProductAttributeAssignment,
                valueIds.map((attributeValueId) => ({ productId, attributeValueId })),
            );
        });
    }
}
