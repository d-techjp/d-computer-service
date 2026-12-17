import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Chiều ghi của `/sync/*`:
 * - `sync_writes` ghi lại từng lệnh kèm kết quả, để máy shop mất mạng rồi gửi lại
 *   cùng `Idempotency-Key` thì nhận kết quả cũ thay vì nhập kho hai lần;
 * - sổ kho có thêm nguồn `api` để phân biệt với nhập tay.
 *
 * `ADD VALUE` chạy được trong transaction (Postgres 12+) vì giá trị mới chưa dùng ở đây.
 */
export class CreateSyncWrites1789400000000 implements MigrationInterface {
    name = 'CreateSyncWrites1789400000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "sync_writes" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "api_key_id" uuid NOT NULL,
                "idempotency_key" character varying(100) NOT NULL,
                "request_hash" character(64) NOT NULL,
                "response" jsonb,
                CONSTRAINT "pk_sync_writes" PRIMARY KEY ("id"),
                CONSTRAINT "fk_sync_writes_api_key" FOREIGN KEY ("api_key_id")
                    REFERENCES "api_keys"("id") ON DELETE CASCADE
            )
        `);
        await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_sync_writes_key"
            ON "sync_writes" ("api_key_id", "idempotency_key")
        `);
        await queryRunner.query(`
            ALTER TYPE "inventory_transactions_reference_type_enum" ADD VALUE IF NOT EXISTS 'api'
        `);
    }

    /** Postgres không gỡ được một giá trị enum nên phải dựng lại kiểu; dòng `api` về `manual`. */
    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TYPE "inventory_transactions_reference_type_enum"
            RENAME TO "inventory_transactions_reference_type_enum_old"
        `);
        await queryRunner.query(`
            CREATE TYPE "inventory_transactions_reference_type_enum" AS ENUM ('order', 'manual')
        `);
        await queryRunner.query(`
            ALTER TABLE "inventory_transactions"
            ALTER COLUMN "reference_type" TYPE "inventory_transactions_reference_type_enum"
            USING CAST(
                CASE WHEN CAST("reference_type" AS text) = 'api' THEN 'manual'
                     ELSE CAST("reference_type" AS text) END
                AS "inventory_transactions_reference_type_enum"
            )
        `);
        await queryRunner.query(`DROP TYPE "inventory_transactions_reference_type_enum_old"`);
        await queryRunner.query(`DROP TABLE "sync_writes"`);
    }
}
