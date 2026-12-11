import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Tình trạng hàng mới / cũ của sản phẩm (DT-17).
 *
 * `condition` đặt theo sản phẩm (không theo biến thể): một model đã qua sử dụng thì
 * mọi biến thể của nó đều là hàng cũ. Dùng enum thay vì cờ boolean để sau này thêm
 * được 未使用品 / 再生品 mà không phải đổi cột. Mọi sản phẩm sẵn có mặc định là `new`
 * — cửa hàng tự đánh dấu hàng cũ trong admin.
 */
export class AddProductCondition1789000000000 implements MigrationInterface {
    name = 'AddProductCondition1789000000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "products_condition_enum" AS ENUM('new', 'used')`);
        await queryRunner.query(
            `ALTER TABLE "products" ADD "condition" "products_condition_enum" NOT NULL DEFAULT 'new'`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "products" DROP COLUMN "condition"`);
        await queryRunner.query(`DROP TYPE "products_condition_enum"`);
    }
}
