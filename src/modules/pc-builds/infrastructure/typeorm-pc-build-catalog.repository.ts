import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, type SelectQueryBuilder } from 'typeorm';
import type { RepositoryPage } from '../../../common/interfaces/repository-page.interface';
import { ProductVariant } from '../../products/entities/product-variant.entity';
import {
    type CatalogCandidate,
    type CatalogCriteria,
    type CatalogPageCriteria,
    PcBuildCatalogRepository,
} from '../domain/pc-build-catalog.repository';

/** Cột sắp xếp công khai → biểu thức QueryBuilder */
const SORT_EXPRESSIONS: Record<string, string> = {
    createdAt: 'product.createdAt',
    price: 'variant.price',
    name: 'product.name',
    soldCount: 'variant.soldCount',
};

/** `%` và `_` trong từ khoá là ký tự thường, không phải wildcard */
function likePattern(search: string): string {
    return `%${search.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

interface CandidateRow {
    id: string;
    brand_id: string | null;
    brand_name: string | null;
    value_ids: string[];
}

@Injectable()
export class TypeOrmPcBuildCatalogRepository extends PcBuildCatalogRepository {
    constructor(
        @InjectRepository(ProductVariant) private readonly variants: Repository<ProductVariant>,
    ) {
        super();
    }

    /**
     * Một dòng mỗi sản phẩm. Lưu trữ (archived) bị loại; nháp / hết hàng vẫn hiện
     * (cờ `sellable` ở tầng trên) vì Build PC soạn tại quầy, hàng có thể chưa lên web.
     */
    async findCandidates(criteria: CatalogCriteria): Promise<CatalogCandidate[]> {
        const params: unknown[] = [criteria.categoryId];
        const variantFilters = this.variantFilterSql(criteria, params, 'p.name');
        const rows: CandidateRow[] = await this.variants.query(
            `SELECT p.id, p.brand_id, b.name AS brand_name,
                    COALESCE(
                        array_agg(DISTINCT a.attribute_value_id)
                            FILTER (WHERE a.attribute_value_id IS NOT NULL),
                        '{}'
                    ) AS value_ids
             FROM products p
             JOIN categories c ON c.id = p.category_id
             LEFT JOIN brands b ON b.id = p.brand_id AND b.deleted_at IS NULL
             LEFT JOIN product_attribute_assignments a ON a.product_id = p.id
             WHERE p.deleted_at IS NULL
               AND p.product_type = 'standard'
               AND p.status <> 'archived'
               AND (c.id = $1 OR c.parent_id = $1)
               AND EXISTS (
                   SELECT 1 FROM product_variants v
                   WHERE v.product_id = p.id AND v.deleted_at IS NULL AND v.is_active
                   ${variantFilters}
               )
             GROUP BY p.id, b.name`,
            params,
        );

        return rows.map((row) => ({
            id: row.id,
            brandId: row.brand_id,
            brandName: row.brand_name,
            valueIds: row.value_ids,
        }));
    }

    async findVariantPage(criteria: CatalogPageCriteria): Promise<RepositoryPage<ProductVariant>> {
        if (criteria.productIds.length === 0) return { items: [], total: 0 };

        const qb = this.variants
            .createQueryBuilder('variant')
            .innerJoinAndSelect('variant.product', 'product', 'product.deletedAt IS NULL')
            .leftJoinAndSelect('product.brand', 'brand')
            .where('variant.productId IN (:...ids)', { ids: criteria.productIds })
            .andWhere('variant.isActive = true');
        this.applyVariantFilters(qb, criteria);

        const [items, total] = await qb
            .orderBy(
                SORT_EXPRESSIONS[criteria.sortBy] ?? SORT_EXPRESSIONS.createdAt,
                criteria.sortOrder,
            )
            .addOrderBy('variant.position', 'ASC')
            .addOrderBy('variant.id', 'ASC')
            .skip(criteria.skip)
            .take(criteria.take)
            .getManyAndCount();
        return { items, total };
    }

    /**
     * Cùng điều kiện tồn/từ khoá cho ứng viên (SQL thô, alias `v`) và cho trang
     * biến thể (QueryBuilder) — hai nơi lệch nhau là facet đếm một đằng, danh sách
     * ra một nẻo.
     */
    private variantFilterSql(criteria: CatalogCriteria, params: unknown[], nameColumn: string) {
        const parts: string[] = [];
        if (criteria.inStock) parts.push('AND (v.stock > 0 OR NOT v.track_inventory)');
        if (criteria.search) {
            params.push(likePattern(criteria.search));
            const n = params.length;
            parts.push(
                `AND (${nameColumn} ILIKE $${n} OR v.sku ILIKE $${n} OR v.name ILIKE $${n})`,
            );
        }
        return parts.join(' ');
    }

    private applyVariantFilters(qb: SelectQueryBuilder<ProductVariant>, criteria: CatalogCriteria) {
        if (criteria.inStock) {
            qb.andWhere('(variant.stock > 0 OR variant.trackInventory = false)');
        }
        if (criteria.search) {
            qb.andWhere(
                '(product.name ILIKE :search OR variant.sku ILIKE :search OR variant.name ILIKE :search)',
                { search: likePattern(criteria.search) },
            );
        }
    }
}
