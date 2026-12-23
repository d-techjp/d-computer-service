import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Nhật ký hoạt động đọc được: `resource_name` (tên đối tượng chụp lúc ghi log) và
 * `changes` (các trường cũ → mới). Log mới do `ActivityLogInterceptor` tự điền.
 *
 * Log cũ được điền bù TÊN một lần từ bản ghi còn tồn tại (kể cả đã xoá mềm) — tên hiện
 * tại, không phải tên lúc thao tác, nhưng vẫn hơn hẳn một UUID. `changes` của log cũ
 * không dựng lại được nên để null.
 */
const NAME_BACKFILL: Array<{ resources: string[]; table: string; expression: string }> = [
    {
        resources: ['product', 'product_description', 'product_option', 'product_attributes'],
        table: 'products',
        expression: 't."name"',
    },
    {
        resources: ['order', 'order_payment', 'order_source'],
        table: 'orders',
        expression: 't."code"',
    },
    {
        resources: ['category', 'category_refinements'],
        table: 'categories',
        expression: 't."name"',
    },
    { resources: ['brand'], table: 'brands', expression: 't."name"' },
    { resources: ['article'], table: 'articles', expression: 't."title"' },
    { resources: ['page'], table: 'pages', expression: 't."title"' },
    { resources: ['carousel'], table: 'carousels', expression: 't."name"' },
    { resources: ['user', 'user_role'], table: 'users', expression: 't."full_name"' },
    { resources: ['role', 'role_permissions'], table: 'roles', expression: 't."name"' },
    {
        resources: ['api_key'],
        table: 'api_keys',
        expression: `t."name" || ' (' || t."prefix" || ')'`,
    },
    {
        resources: ['pc_build'],
        table: 'pc_builds',
        expression: `t."code" || ' · ' || t."name"`,
    },
];

export class AddActivityLogResourceNameAndChanges1789500000000 implements MigrationInterface {
    name = 'AddActivityLogResourceNameAndChanges1789500000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "activity_logs" ADD "resource_name" character varying(255)`,
        );
        await queryRunner.query(`ALTER TABLE "activity_logs" ADD "changes" jsonb`);

        for (const { resources, table, expression } of NAME_BACKFILL) {
            await queryRunner.query(
                `UPDATE "activity_logs" l
                 SET "resource_name" = LEFT(${expression}, 255)
                 FROM "${table}" t
                 WHERE l."resource" = ANY($1) AND l."resource_id" = CAST(t."id" AS text)`,
                [resources],
            );
        }

        // Biến thể: tên sản phẩm + SKU, giống cách interceptor ghi cho log mới
        await queryRunner.query(
            `UPDATE "activity_logs" l
             SET "resource_name" = LEFT(p."name" || ' (' || v."sku" || ')', 255)
             FROM "product_variants" v
             JOIN "products" p ON p."id" = v."product_id"
             WHERE l."resource" = ANY($1) AND l."resource_id" = CAST(v."id" AS text)`,
            [['product_variant', 'product_variant_stock', 'product_bundle_item']],
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "activity_logs" DROP COLUMN "changes"`);
        await queryRunner.query(`ALTER TABLE "activity_logs" DROP COLUMN "resource_name"`);
    }
}
