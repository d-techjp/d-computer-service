import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Build PC tại quầy (DT-5): `pc_builds` (cấu hình + phí lắp ráp + khách) và
 * `pc_build_items` (linh kiện, giá/tên snapshot lúc lưu).
 *
 * `variant_id` SET NULL chứ không RESTRICT như bundle: báo giá cũ không được chặn
 * việc xoá biến thể, và dòng vẫn đọc được nhờ snapshot. Mã 請求書 lấy số thứ tự
 * từ sequence riêng để hai người tạo cùng lúc không bao giờ trùng.
 */
export class CreatePcBuilds1788400000000 implements MigrationInterface {
    name = 'CreatePcBuilds1788400000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE SEQUENCE "pc_build_code_seq" START 1`);

        await queryRunner.query(`
            CREATE TABLE "pc_builds" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "deleted_at" TIMESTAMP WITH TIME ZONE,
                "code" character varying(30) NOT NULL,
                "name" character varying(150) NOT NULL,
                "customer_id" uuid,
                "customer_name" character varying(150) NOT NULL DEFAULT '',
                "customer_phone" character varying(30) NOT NULL DEFAULT '',
                "customer_address" character varying(500) NOT NULL DEFAULT '',
                "assembly_fee" numeric(14,2) NOT NULL DEFAULT 0,
                "parts_total" numeric(14,2) NOT NULL DEFAULT 0,
                "total" numeric(14,2) NOT NULL DEFAULT 0,
                "note" text,
                "created_by_id" uuid,
                "updated_by_id" uuid,
                CONSTRAINT "pk_pc_builds" PRIMARY KEY ("id"),
                CONSTRAINT "fk_pc_builds_customer" FOREIGN KEY ("customer_id")
                    REFERENCES "users"("id") ON DELETE SET NULL,
                CONSTRAINT "fk_pc_builds_created_by" FOREIGN KEY ("created_by_id")
                    REFERENCES "users"("id") ON DELETE SET NULL,
                CONSTRAINT "fk_pc_builds_updated_by" FOREIGN KEY ("updated_by_id")
                    REFERENCES "users"("id") ON DELETE SET NULL
            )
        `);
        await queryRunner.query(`CREATE UNIQUE INDEX "uq_pc_builds_code" ON "pc_builds" ("code")`);
        await queryRunner.query(
            `CREATE INDEX "idx_pc_builds_created_at" ON "pc_builds" ("created_at")`,
        );

        await queryRunner.query(`
            CREATE TABLE "pc_build_items" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "pc_build_id" uuid NOT NULL,
                "slot" character varying(20) NOT NULL,
                "variant_id" uuid,
                "product_name" character varying(255) NOT NULL,
                "variant_name" character varying(255) NOT NULL DEFAULT '',
                "sku" character varying(100) NOT NULL,
                "unit_price" numeric(14,2) NOT NULL,
                "quantity" integer NOT NULL DEFAULT 1,
                "position" integer NOT NULL DEFAULT 0,
                CONSTRAINT "pk_pc_build_items" PRIMARY KEY ("id"),
                CONSTRAINT "fk_pc_build_items_build" FOREIGN KEY ("pc_build_id")
                    REFERENCES "pc_builds"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_pc_build_items_variant" FOREIGN KEY ("variant_id")
                    REFERENCES "product_variants"("id") ON DELETE SET NULL
            )
        `);
        await queryRunner.query(
            `CREATE INDEX "idx_pc_build_items_build" ON "pc_build_items" ("pc_build_id")`,
        );
        await queryRunner.query(
            `CREATE INDEX "idx_pc_build_items_variant" ON "pc_build_items" ("variant_id")`,
        );

        // Cấp quyền ngay trong migration: seedRoles bỏ qua role đã tồn tại, nên trên DB
        // đang chạy permission mới sẽ không được gán cho ai và cả admin cũng nhận 403
        await queryRunner.query(`
            INSERT INTO "permissions" ("code", "name", "module", "description")
            VALUES (
                'pc_builds.manage',
                'Build PC',
                'order',
                'Soạn, sửa, nhân bản cấu hình Build PC và in 請求書 cho khách'
            )
            ON CONFLICT ("code") DO NOTHING
        `);
        await queryRunner.query(`
            INSERT INTO "role_permissions" ("role_id", "permission_id")
            SELECT r.id, p.id
            FROM "roles" r
            CROSS JOIN "permissions" p
            WHERE p.code = 'pc_builds.manage'
                AND r.code IN ('admin', 'staff')
            ON CONFLICT DO NOTHING
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DELETE FROM "permissions" WHERE "code" = 'pc_builds.manage'`);
        await queryRunner.query(`DROP TABLE "pc_build_items"`);
        await queryRunner.query(`DROP TABLE "pc_builds"`);
        await queryRunner.query(`DROP SEQUENCE "pc_build_code_seq"`);
    }
}
