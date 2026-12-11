import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Hộp thư nhận tin nhắn từ form "Liên hệ" của storefront — tách khỏi hộp thư báo
 * đơn mới vì hai việc thường do hai người/bộ phận khác nhau xử lý. Rỗng thì tin
 * nhắn gửi về email hỗ trợ (`site_settings.support_email`).
 */
export class AddContactNotifyEmails1789100000000 implements MigrationInterface {
    name = 'AddContactNotifyEmails1789100000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "notification_settings" ADD "contact_notify_emails" jsonb NOT NULL DEFAULT '[]'::jsonb`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "notification_settings" DROP COLUMN "contact_notify_emails"`,
        );
    }
}
