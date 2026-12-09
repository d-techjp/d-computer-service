import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Nhân viên bán của đơn tại quầy (DT-10): in lên 請求書 / bill.
 *
 * - `sales_staff_id`: để lọc / thống kê theo nhân viên sau này. SET NULL: xoá tài
 *   khoản nhân viên không được kéo theo đơn đã bán.
 * - `sales_staff_name`: chụp tên lúc bán, giống `order_items` chụp tên sản phẩm —
 *   chứng từ in lại phải giữ nguyên dù nhân viên đổi tên hay nghỉ việc.
 *
 * Đơn online và đơn cũ để null (không có người bán tại quầy).
 */
export class AddOrderSalesStaff1788800000000 implements MigrationInterface {
    name = 'AddOrderSalesStaff1788800000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "orders" ADD "sales_staff_id" uuid`);
        await queryRunner.query(`ALTER TABLE "orders" ADD "sales_staff_name" varchar(150)`);
        await queryRunner.query(`
            ALTER TABLE "orders" ADD CONSTRAINT "fk_orders_sales_staff"
                FOREIGN KEY ("sales_staff_id") REFERENCES "users"("id") ON DELETE SET NULL
        `);
        await queryRunner.query(
            `CREATE INDEX "idx_orders_sales_staff" ON "orders" ("sales_staff_id")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "idx_orders_sales_staff"`);
        await queryRunner.query(`ALTER TABLE "orders" DROP CONSTRAINT "fk_orders_sales_staff"`);
        await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "sales_staff_name"`);
        await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "sales_staff_id"`);
    }
}
