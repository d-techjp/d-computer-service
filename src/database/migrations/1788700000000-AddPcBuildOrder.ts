import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Tạo đơn hàng từ cấu hình Build PC (DT-6).
 *
 * - `orders.assembly_fee`: phí lắp ráp là tiền dịch vụ, không có biến thể nào để
 *   làm dòng đơn, nên đứng riêng như `shipping_fee` và cộng vào `total`.
 * - `orders.pc_build_id`: một cấu hình lên được NHIỀU đơn (bán cùng cấu hình cho
 *   nhiều khách / nhiều lần), nên đơn trỏ về cấu hình chứ không ngược lại.
 *   SET NULL: xoá cấu hình không được kéo theo đơn đã bán.
 */
export class AddPcBuildOrder1788700000000 implements MigrationInterface {
    name = 'AddPcBuildOrder1788700000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "orders" ADD "assembly_fee" numeric(14,2) NOT NULL DEFAULT 0`,
        );
        await queryRunner.query(`ALTER TABLE "orders" ADD "pc_build_id" uuid`);
        await queryRunner.query(`
            ALTER TABLE "orders" ADD CONSTRAINT "fk_orders_pc_build"
                FOREIGN KEY ("pc_build_id") REFERENCES "pc_builds"("id") ON DELETE SET NULL
        `);
        await queryRunner.query(`CREATE INDEX "idx_orders_pc_build" ON "orders" ("pc_build_id")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "idx_orders_pc_build"`);
        await queryRunner.query(`ALTER TABLE "orders" DROP CONSTRAINT "fk_orders_pc_build"`);
        await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "pc_build_id"`);
        await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "assembly_fee"`);
    }
}
