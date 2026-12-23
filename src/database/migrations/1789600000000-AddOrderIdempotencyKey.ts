import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Mã chống tạo trùng đơn tại quầy. Màn POS gửi header `Idempotency-Key`; mất mạng
 * đúng lúc server trả kết quả rồi thu ngân bấm lại thì nhận về đơn đã tạo, không
 * sinh đơn thứ hai (kho trừ hai lần, doanh thu tính đôi).
 *
 * Index duy nhất chỉ tính dòng có mã: đơn online và đơn cũ để null.
 */
export class AddOrderIdempotencyKey1789600000000 implements MigrationInterface {
    name = 'AddOrderIdempotencyKey1789600000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "orders" ADD COLUMN "idempotency_key" character varying(100)`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "uq_orders_idempotency_key" ON "orders" ("idempotency_key") WHERE "idempotency_key" IS NOT NULL`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."uq_orders_idempotency_key"`);
        await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "idempotency_key"`);
    }
}
