import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import type { RepositoryPage } from '../../../common/interfaces/repository-page.interface';
import { resolveSortColumn } from '../../../common/utils/query.util';
import { Category } from '../../categories/entities/category.entity';
import { Order } from '../../orders/entities/order.entity';
import { ProductVariant } from '../../products/entities/product-variant.entity';
import { PcBuildsRepository, type PcBuildListRow } from '../domain/pc-builds.repository';
import type { QueryPcBuildDto } from '../dto/query-pc-build.dto';
import { PcBuildItem } from '../entities/pc-build-item.entity';
import { PcBuild } from '../entities/pc-build.entity';

const SORTABLE_COLUMNS = ['createdAt', 'updatedAt', 'total', 'name', 'code'] as const;
const CODE_SEQUENCE = 'pc_build_code_seq';

@Injectable()
export class TypeOrmPcBuildsRepository extends PcBuildsRepository {
    constructor(
        @InjectRepository(PcBuild) private readonly repo: Repository<PcBuild>,
        @InjectRepository(ProductVariant) private readonly variants: Repository<ProductVariant>,
        @InjectRepository(Category) private readonly categories: Repository<Category>,
        @InjectRepository(Order) private readonly orders: Repository<Order>,
    ) {
        super();
    }

    create(data: Partial<PcBuild>): PcBuild {
        return this.repo.create(data);
    }

    async saveWithItems(build: PcBuild, items?: Partial<PcBuildItem>[]): Promise<PcBuild> {
        return this.repo.manager.transaction(async (manager) => {
            // Bỏ `items` khỏi entity khi lưu dòng cha: cascade insert sẽ chèn trùng
            // với bước thay danh sách bên dưới
            const { items: _ignored, ...parent } = build;
            const saved = await manager.save(PcBuild, parent);
            if (items) {
                await manager.delete(PcBuildItem, { pcBuildId: saved.id });
                await manager.insert(
                    PcBuildItem,
                    items.map((item) => ({ ...item, pcBuildId: saved.id })),
                );
            }
            return saved;
        });
    }

    async search(criteria: QueryPcBuildDto): Promise<RepositoryPage<PcBuildListRow>> {
        const qb = this.repo
            .createQueryBuilder('build')
            .leftJoin('build.createdBy', 'createdBy')
            .addSelect(['createdBy.id', 'createdBy.fullName']);

        if (criteria.search) {
            qb.andWhere(
                `(build.code ILIKE :search OR build.name ILIKE :search
                  OR build.customerName ILIKE :search OR build.customerPhone ILIKE :search)`,
                { search: `%${criteria.search}%` },
            );
        }

        const sortBy = resolveSortColumn(criteria.sortBy, SORTABLE_COLUMNS, 'createdAt');
        qb.orderBy(`build.${sortBy}`, criteria.sortOrder)
            .addOrderBy('build.id', 'ASC')
            .skip(criteria.skip)
            .take(criteria.limit);

        const [builds, total] = await qb.getManyAndCount();
        const counts = await this.countItems(builds.map((build) => build.id));
        const items = builds.map((build) => ({ build, itemCount: counts.get(build.id) ?? 0 }));
        return { items, total };
    }

    /** Số dòng linh kiện theo từng cấu hình của trang hiện tại — một truy vấn gộp */
    private async countItems(buildIds: string[]): Promise<Map<string, number>> {
        if (buildIds.length === 0) return new Map();
        const rows: { buildId: string; count: string }[] = await this.repo.manager
            .createQueryBuilder(PcBuildItem, 'item')
            .select('item.pcBuildId', 'buildId')
            .addSelect('COUNT(*)', 'count')
            .where('item.pcBuildId IN (:...buildIds)', { buildIds })
            .groupBy('item.pcBuildId')
            .getRawMany();
        // getRawMany trả chuỗi cho COUNT -> Number()
        return new Map(rows.map((row) => [row.buildId, Number(row.count)]));
    }

    async findOrdersByBuild(buildIds: string[]): Promise<Map<string, Order[]>> {
        if (buildIds.length === 0) return new Map();
        // QueryBuilder + chọn cột: `find` sẽ kéo theo items (eager) của từng đơn
        const rows = await this.orders
            .createQueryBuilder('order')
            .select([
                'order.id',
                'order.code',
                'order.status',
                'order.paymentStatus',
                'order.paymentMethod',
                'order.total',
                'order.pcBuildId',
                'order.createdAt',
            ])
            .where('order.pcBuildId IN (:...buildIds)', { buildIds })
            .orderBy('order.createdAt', 'DESC')
            .getMany();
        const byBuild = new Map<string, Order[]>();
        for (const order of rows) {
            const key = order.pcBuildId as string;
            byBuild.set(key, [...(byBuild.get(key) ?? []), order]);
        }
        return byBuild;
    }

    findById(id: string): Promise<PcBuild | null> {
        return this.repo
            .createQueryBuilder('build')
            .leftJoinAndSelect('build.items', 'item')
            .leftJoin('build.createdBy', 'createdBy')
            .addSelect(['createdBy.id', 'createdBy.fullName'])
            .leftJoin('build.updatedBy', 'updatedBy')
            .addSelect(['updatedBy.id', 'updatedBy.fullName'])
            .where('build.id = :id', { id })
            .orderBy('item.position', 'ASC')
            .getOne();
    }

    async softRemove(build: PcBuild): Promise<void> {
        await this.repo.softDelete(build.id);
    }

    async nextCodeSequence(): Promise<number> {
        const rows: { value: string }[] = await this.repo.query(
            `SELECT nextval('${CODE_SEQUENCE}') AS value`,
        );
        return Number(rows[0].value);
    }

    findComponentVariants(ids: string[]): Promise<ProductVariant[]> {
        if (ids.length === 0) return Promise.resolve([]);
        return this.componentQuery().where('variant.id IN (:...ids)', { ids }).getMany();
    }

    async findComponentByCode(code: string): Promise<ProductVariant | null> {
        return (
            (await this.componentQuery().where('variant.sku = :code', { code }).getOne()) ??
            (await this.componentQuery().where('variant.barcode = :code', { code }).getOne())
        );
    }

    /** Inner join product: xoá mềm product KHÔNG xoá mềm variant, phải tự lọc */
    private componentQuery() {
        return this.variants
            .createQueryBuilder('variant')
            .innerJoinAndSelect('variant.product', 'product', 'product.deletedAt IS NULL')
            .leftJoinAndSelect('product.category', 'category')
            .leftJoinAndSelect('category.parent', 'parentCategory');
    }

    async findCategoryIdsByCodes(codes: string[]): Promise<Map<string, string>> {
        const rows = await this.categories.find({
            select: { id: true, skuCode: true },
            where: { skuCode: In(codes) },
        });
        return new Map(rows.map((row) => [row.skuCode as string, row.id]));
    }
}
