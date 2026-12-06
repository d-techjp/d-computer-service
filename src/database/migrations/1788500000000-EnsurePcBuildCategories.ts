import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Đảm bảo có đủ 9 danh mục linh kiện mà Build PC nối theo `sku_code`
 * (xem `PC_BUILD_SLOTS`). Local đã có do nhập tay, prod thì không chắc — nên
 * migration này chỉ bù chỗ thiếu, không đè dữ liệu admin đã sửa:
 *   1. Đã có danh mục sống mang mã đó → bỏ qua (kể cả khi tên/slug khác).
 *   2. Có danh mục sống trùng slug nhưng chưa có mã → chỉ gắn mã.
 *   3. Không có gì → tạo mới dưới danh mục cha (PCパーツ, riêng màn hình ở 周辺機器).
 * Tên tiếng Nhật vì storefront chỉ còn tiếng Nhật.
 */
interface CategorySeed {
    code: string;
    slug: string;
    name: string;
    parentCode: string | null;
    sortOrder: number;
}

const PARENTS: CategorySeed[] = [
    { code: 'PART', slug: 'pc-parts', name: 'PCパーツ', parentCode: null, sortOrder: 0 },
    { code: 'ACC', slug: 'accessories', name: '周辺機器', parentCode: null, sortOrder: 0 },
];

const SLOT_CATEGORIES: CategorySeed[] = [
    { code: 'CPU', slug: 'cpu', name: 'CPU', parentCode: 'PART', sortOrder: 1 },
    { code: 'MB', slug: 'motherboard', name: 'マザーボード', parentCode: 'PART', sortOrder: 2 },
    { code: 'RAM', slug: 'memory', name: 'メモリ', parentCode: 'PART', sortOrder: 3 },
    {
        code: 'VGA',
        slug: 'graphics-card',
        name: 'グラフィックボード（GPU）',
        parentCode: 'PART',
        sortOrder: 4,
    },
    { code: 'STOR', slug: 'storage', name: 'SSD・ストレージ', parentCode: 'PART', sortOrder: 5 },
    { code: 'PSU', slug: 'power-supply', name: '電源ユニット', parentCode: 'PART', sortOrder: 6 },
    { code: 'COOL', slug: 'cpu-cooler', name: 'CPUクーラー', parentCode: 'PART', sortOrder: 7 },
    { code: 'CASE', slug: 'pc-case', name: 'PCケース', parentCode: 'PART', sortOrder: 8 },
    { code: 'MON', slug: 'monitor', name: 'モニター', parentCode: 'ACC', sortOrder: 1 },
];

export class EnsurePcBuildCategories1788500000000 implements MigrationInterface {
    public async up(queryRunner: QueryRunner): Promise<void> {
        // Cha trước, con sau — con cần id của cha
        for (const seed of [...PARENTS, ...SLOT_CATEGORIES]) {
            await this.ensure(queryRunner, seed);
        }
    }

    /**
     * Chỉ xoá danh mục còn rỗng (không sản phẩm, không danh mục con, không bài
     * viết): không phân biệt được bản do migration tạo với bản admin tạo tay,
     * nên tuyệt đối không xoá thứ đang được dùng. Hệ quả chấp nhận được: danh mục
     * rỗng có từ trước (chỉ được gắn mã ở bước 2) cũng bị xoá theo.
     */
    public async down(queryRunner: QueryRunner): Promise<void> {
        for (const seed of [...SLOT_CATEGORIES, ...PARENTS]) {
            await queryRunner.query(
                `DELETE FROM "categories" c
                 WHERE c."slug" IN ($1, $3) AND c."sku_code" = $2 AND c."deleted_at" IS NULL
                   AND NOT EXISTS (SELECT 1 FROM "products" p WHERE p."category_id" = c."id")
                   AND NOT EXISTS (SELECT 1 FROM "categories" ch WHERE ch."parent_id" = c."id")
                   AND NOT EXISTS (SELECT 1 FROM "articles" a WHERE a."category_id" = c."id")`,
                [seed.slug, seed.code, `${seed.slug}-${seed.code.toLowerCase()}`],
            );
        }
    }

    private async ensure(queryRunner: QueryRunner, seed: CategorySeed): Promise<void> {
        const byCode = (await queryRunner.query(
            `SELECT "id" FROM "categories" WHERE "sku_code" = $1 AND "deleted_at" IS NULL`,
            [seed.code],
        )) as { id: string }[];
        if (byCode.length > 0) return;

        const bySlug = (await queryRunner.query(
            `SELECT "id", "sku_code" FROM "categories" WHERE "slug" = $1 AND "deleted_at" IS NULL`,
            [seed.slug],
        )) as { id: string; sku_code: string | null }[];
        if (bySlug.length > 0 && bySlug[0].sku_code === null) {
            await queryRunner.query(`UPDATE "categories" SET "sku_code" = $1 WHERE "id" = $2`, [
                seed.code,
                bySlug[0].id,
            ]);
            return;
        }

        // Slug đã bị danh mục mang mã khác chiếm: đổi slug thay vì để INSERT vỡ
        // unique — migration chạy lúc boot prod, vỡ là sập cả API.
        const slug = bySlug.length > 0 ? `${seed.slug}-${seed.code.toLowerCase()}` : seed.slug;
        await queryRunner.query(
            `INSERT INTO "categories" ("name", "slug", "sku_code", "parent_id", "sort_order")
             VALUES ($1, $2, $3,
                (SELECT "id" FROM "categories"
                 WHERE "sku_code" = $4 AND "deleted_at" IS NULL LIMIT 1),
                $5)`,
            [seed.name, slug, seed.code, seed.parentCode, seed.sortOrder],
        );
    }
}
