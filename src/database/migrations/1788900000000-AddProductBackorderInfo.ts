import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Hàng đặt theo yêu cầu & thời gian dự kiến có hàng (DT-2, DT-3, DT-4).
 *
 * - `is_price_on_request`: sản phẩm "取り寄せ品" — storefront hiện nhãn 取り寄せ品
 *   thay cho giá và badge, khách phải liên hệ cửa hàng, không thêm giỏ / đặt online.
 *   Một cờ thay cho hai cờ "không có giá" + "giá thương lượng" của hai ticket gốc:
 *   cửa hàng chốt chỉ cần một trạng thái, và hai cờ dễ mâu thuẫn nhau.
 * - `restock_lead_min_months` / `restock_lead_max_months`: "khoảng 1–3 tháng nữa có
 *   hàng", hiện khi hết hàng hoặc là 取り寄せ品. Đặt theo sản phẩm (không theo biến
 *   thể): nguồn hàng là của cả model. null = chưa khai, storefront không hiện gì.
 */
export class AddProductBackorderInfo1788900000000 implements MigrationInterface {
    name = 'AddProductBackorderInfo1788900000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "products" ADD "is_price_on_request" boolean NOT NULL DEFAULT false`,
        );
        await queryRunner.query(`ALTER TABLE "products" ADD "restock_lead_min_months" integer`);
        await queryRunner.query(`ALTER TABLE "products" ADD "restock_lead_max_months" integer`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "products" DROP COLUMN "restock_lead_max_months"`);
        await queryRunner.query(`ALTER TABLE "products" DROP COLUMN "restock_lead_min_months"`);
        await queryRunner.query(`ALTER TABLE "products" DROP COLUMN "is_price_on_request"`);
    }
}
