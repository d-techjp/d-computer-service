import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Bảng `api_keys`: khoá chỉ đọc cho máy ở shop gọi `/sync/*`. Chỉ lưu hash của key.
 *
 * Kèm permission `api_keys.manage`, mặc định chỉ admin: key đọc được tên, SĐT, địa
 * chỉ của mọi khách nên không để nhân viên tự tạo. Cấp quyền ngay ở migration vì
 * `seedRoles` bỏ qua role đã tồn tại. Chạy xong nhớ xoá cache Redis
 * `d-computer-service:permissions:role:admin`, không thì admin nhận 403 tới 1 giờ.
 */
export class CreateApiKeys1789300000000 implements MigrationInterface {
    name = 'CreateApiKeys1789300000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "api_keys" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "name" character varying(100) NOT NULL,
                "prefix" character varying(24) NOT NULL,
                "key_hash" character(64) NOT NULL,
                "scopes" text array NOT NULL,
                "expires_at" TIMESTAMP WITH TIME ZONE,
                "revoked_at" TIMESTAMP WITH TIME ZONE,
                "last_used_at" TIMESTAMP WITH TIME ZONE,
                "last_used_ip" character varying(64),
                "created_by_id" uuid,
                CONSTRAINT "pk_api_keys" PRIMARY KEY ("id"),
                CONSTRAINT "fk_api_keys_created_by" FOREIGN KEY ("created_by_id")
                    REFERENCES "users"("id") ON DELETE SET NULL
            )
        `);
        await queryRunner.query(
            `CREATE UNIQUE INDEX "uq_api_keys_key_hash" ON "api_keys" ("key_hash")`,
        );

        await queryRunner.query(`
            INSERT INTO "permissions" ("code", "name", "module", "description")
            VALUES (
                'api_keys.manage',
                'Quản lý kết nối API',
                'system',
                'Tạo, thu hồi API key cho phần mềm ở shop đọc đơn hàng, sản phẩm, tồn kho'
            )
            ON CONFLICT ("code") DO NOTHING
        `);
        await queryRunner.query(`
            INSERT INTO "role_permissions" ("role_id", "permission_id")
            SELECT r.id, p.id
            FROM "roles" r
            CROSS JOIN "permissions" p
            WHERE p.code = 'api_keys.manage' AND r.code = 'admin'
            ON CONFLICT DO NOTHING
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DELETE FROM "permissions" WHERE "code" = 'api_keys.manage'`);
        await queryRunner.query(`DROP TABLE "api_keys"`);
    }
}
