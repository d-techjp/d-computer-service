import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, Repository } from 'typeorm';
import type { RepositoryPage } from '../../../common/interfaces/repository-page.interface';
import { resolveSortColumn } from '../../../common/utils/query.util';
import { Product } from '../../products/entities/product.entity';
import type { QueryBrandDto } from '../dto/query-brand.dto';
import { BrandsRepository } from '../domain/brands.repository';
import { Brand } from '../entities/brand.entity';

const SORTABLE_COLUMNS = ['createdAt', 'updatedAt', 'name', 'sortOrder'] as const;

/** Adapter TypeORM/Postgres cho `BrandsRepository` — toàn bộ QueryBuilder sống ở đây. */
@Injectable()
export class TypeOrmBrandsRepository extends BrandsRepository {
    constructor(@InjectRepository(Brand) private readonly repo: Repository<Brand>) {
        super();
    }

    create(data: Partial<Brand>): Brand {
        return this.repo.create(data);
    }

    save(brand: Brand): Promise<Brand> {
        return this.repo.save(brand);
    }

    async search(criteria: QueryBrandDto): Promise<RepositoryPage<Brand>> {
        const qb = this.repo.createQueryBuilder('brand');

        if (criteria.search) {
            qb.andWhere('(brand.name ILIKE :search OR brand.slug ILIKE :search)', {
                search: `%${criteria.search}%`,
            });
        }
        if (criteria.isActive !== undefined) {
            qb.andWhere('brand.isActive = :isActive', { isActive: criteria.isActive });
        }
        if (criteria.country)
            qb.andWhere('brand.country = :country', { country: criteria.country });

        const sortBy = resolveSortColumn(criteria.sortBy, SORTABLE_COLUMNS, 'sortOrder');
        qb.orderBy(`brand.${sortBy}`, criteria.sortOrder).skip(criteria.skip).take(criteria.limit);

        const [items, total] = await qb.getManyAndCount();
        await this.attachProductCounts(items);
        return { items, total };
    }

    /** Gắn `productCount` cho một trang brand bằng đúng MỘT truy vấn GROUP BY — xem tương tự ở `TypeOrmCategoriesRepository`. */
    private async attachProductCounts(brands: Brand[]): Promise<void> {
        if (brands.length === 0) return;
        for (const brand of brands) brand.productCount = 0;

        const brandIds = brands.map((brand) => brand.id);
        const rows = await this.repo.manager
            .createQueryBuilder(Product, 'product')
            .select('product.brandId', 'brandId')
            .addSelect('COUNT(*)', 'count')
            .where('product.brandId IN (:...brandIds)', { brandIds })
            .groupBy('product.brandId')
            .getRawMany<{ brandId: string; count: string }>();

        const countByBrandId = new Map(rows.map((row) => [row.brandId, Number(row.count)]));
        for (const brand of brands) {
            brand.productCount = countByBrandId.get(brand.id) ?? 0;
        }
    }

    findById(id: string): Promise<Brand | null> {
        return this.repo.findOne({ where: { id } });
    }

    findBySlug(slug: string): Promise<Brand | null> {
        return this.repo.findOne({ where: { slug } });
    }

    async softRemove(brand: Brand): Promise<void> {
        await this.repo.softRemove(brand);
    }

    countBySkuCode(skuCode: string, excludeId?: string): Promise<number> {
        return this.repo.count({
            where: excludeId ? { skuCode, id: Not(excludeId) } : { skuCode },
        });
    }

    countBySlug(slug: string, excludeId?: string): Promise<number> {
        return this.repo.count({
            where: excludeId ? { slug, id: Not(excludeId) } : { slug },
        });
    }

    countProductsByBrandId(brandId: string): Promise<number> {
        return this.repo.manager.count(Product, { where: { brandId } });
    }
}
