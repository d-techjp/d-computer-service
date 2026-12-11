import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MailModule } from '../mail/mail.module';
import { NotificationSettingsModule } from '../notification-settings/notification-settings.module';
import { OrdersModule } from '../orders/orders.module';
import { SiteSettingsModule } from '../site-settings/site-settings.module';
import { ContactService } from './application/contact.service';
import { ClientContactController } from './client/client-contact.controller';

/** Form Liên hệ của storefront. Chỉ có mặt client — admin chỉ khai hộp thư nhận ở Cài đặt → Thông báo. */
@Module({
    imports: [AuthModule, MailModule, NotificationSettingsModule, SiteSettingsModule, OrdersModule],
    controllers: [ClientContactController],
    providers: [ContactService],
})
export class ContactModule {}
