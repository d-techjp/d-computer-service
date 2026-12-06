import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * POS tra biến thể theo mã vạch JAN quét từ hộp hàng (`GET /admin/variants/lookup`)
 * nên cần index; unique để một lần quét không bao giờ khớp hai biến thể. Partial
 * giống index SKU: biến thể chưa có mã (đa số) và biến thể đã xoá mềm không tính.
 */
export class AddVariantBarcodeIndex1788100000000 implements MigrationInterface {
    name = 'AddVariantBarcodeIndex1788100000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE UNIQUE INDEX "uq_product_variants_barcode" ON "product_variants" ("barcode") ` +
                `WHERE "barcode" IS NOT NULL AND "deleted_at" IS NULL`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."uq_product_variants_barcode"`);
    }
}
