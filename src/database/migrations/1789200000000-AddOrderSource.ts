import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Nguồn đơn (DT-7): khách đến từ website, cửa hàng, Facebook, TikTok… để thống kê
 * trên dashboard. Tách khỏi `channel` vì `channel` quyết định luồng thanh toán/kho.
 *
 * Đơn cũ: trước đây chỉ có hai cách ra đơn nên suy được chắc chắn — `in_store`
 * là nhân viên lên tại quầy (`store`), còn lại là khách tự đặt trên web. Đơn tại
 * quầy thật ra từ Facebook/TikTok thì nhân viên sửa tay trên trang chi tiết đơn.
 */
export class AddOrderSource1789200000000 implements MigrationInterface {
    name = 'AddOrderSource1789200000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TYPE "public"."orders_source_enum" AS ENUM('website', 'store', 'facebook', 'tiktok', 'other')`,
        );
        await queryRunner.query(
            `ALTER TABLE "orders" ADD COLUMN "source" "public"."orders_source_enum" NOT NULL DEFAULT 'website'`,
        );
        await queryRunner.query(
            `UPDATE "orders" SET "source" = 'store' WHERE "channel" = 'in_store'`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "source"`);
        await queryRunner.query(`DROP TYPE "public"."orders_source_enum"`);
    }
}
