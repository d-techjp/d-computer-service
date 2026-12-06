import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Đổi SKU PC tự ráp kiểu cũ (`PC 01`, `PC-20`, `PC05`) sang chuẩn
 * `{MÃ DANH MỤC}-DT-{SỐ}`: `PC 05` (新品) → `NGPC-DT-0005`, `PC 14` (中古) → `UGPC-DT-0014`.
 *
 * - Giữ nguyên SỐ máy (khớp tên "PC D-05") — dãy số tiếp tục từ đó, gợi ý SKU
 *   cho PC mới sẽ ra số kế tiếp.
 * - `order_items.sku` KHÔNG đổi: là bản chụp lúc bán, đơn cũ vẫn hiện SKU cũ.
 * - Bỏ qua dòng mà danh mục chưa có `sku_code`, hoặc SKU đích đã tồn tại, hoặc
 *   hai SKU cũ cùng ra một SKU đích (vd. `PC 05` và `PC05`) — chỉ đổi dòng đầu.
 * - Lưu bảng đối chiếu `legacy_sku_renames` để `down()` trả lại đúng SKU cũ
 *   (dấu cách hay gạch ngang). Xoá bảng này khi đã chắc không cần rollback.
 */
export class StandardizeLegacyPcSkus1788300000000 implements MigrationInterface {
    name = 'StandardizeLegacyPcSkus1788300000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "legacy_sku_renames" (
                "variant_id" uuid PRIMARY KEY,
                "old_sku" character varying(100) NOT NULL,
                "new_sku" character varying(100) NOT NULL,
                "renamed_at" timestamptz NOT NULL DEFAULT now()
            )`);

        await queryRunner.query(`
            INSERT INTO "legacy_sku_renames" ("variant_id", "old_sku", "new_sku")
            SELECT "id", "sku", "target" FROM (
                SELECT v."id", v."sku",
                       c."sku_code" || '-DT-' ||
                           LPAD(SUBSTRING(v."sku" FROM '[0-9]+$'), 4, '0') AS "target",
                       ROW_NUMBER() OVER (
                           PARTITION BY c."sku_code", CAST(SUBSTRING(v."sku" FROM '[0-9]+$') AS int)
                           ORDER BY v."created_at"
                       ) AS "rank"
                FROM "product_variants" v
                JOIN "products" p ON p."id" = v."product_id" AND p."deleted_at" IS NULL
                JOIN "categories" c ON c."id" = p."category_id" AND c."sku_code" IS NOT NULL
                WHERE v."deleted_at" IS NULL AND v."sku" ~ '^PC[ -]?[0-9]{1,4}$'
            ) candidates
            WHERE "rank" = 1
              AND NOT EXISTS (
                  SELECT 1 FROM "product_variants" taken
                  WHERE taken."sku" = candidates."target" AND taken."deleted_at" IS NULL
              )`);

        await queryRunner.query(`
            UPDATE "product_variants" v SET "sku" = r."new_sku", "updated_at" = now()
            FROM "legacy_sku_renames" r WHERE r."variant_id" = v."id"`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            UPDATE "product_variants" v SET "sku" = r."old_sku", "updated_at" = now()
            FROM "legacy_sku_renames" r
            WHERE r."variant_id" = v."id" AND v."sku" = r."new_sku"`);
        await queryRunner.query(`DROP TABLE "legacy_sku_renames"`);
    }
}
