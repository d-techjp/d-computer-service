import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { MailSender } from '../../mail/infrastructure/mail.sender';
import { NotificationSettingsService } from '../../notification-settings/application/notification-settings.service';
import { OrdersService } from '../../orders/application/orders.service';
import { SiteSettingsService } from '../../site-settings/application/site-settings.service';
import type {
    CreateAccountContactMessageDto,
    CreateContactMessageDto,
} from '../client/dto/create-contact-message.dto';
import { buildContactMail } from './contact-mail.template';

const UNAVAILABLE_MESSAGE =
    'Hiện chưa gửi được tin nhắn. Vui lòng thử lại sau hoặc liên hệ cửa hàng qua điện thoại.';

/**
 * Form Liên hệ: không lưu DB, chỉ chuyển tin nhắn thành email tới cửa hàng. Vì email
 * là kênh DUY NHẤT nên — khác với mail đơn hàng — gửi hỏng phải báo lỗi cho khách,
 * không được im lặng coi như đã nhận.
 */
@Injectable()
export class ContactService {
    private readonly adminUrl: string;

    constructor(
        private readonly mail: MailSender,
        private readonly notificationSettingsService: NotificationSettingsService,
        private readonly siteSettingsService: SiteSettingsService,
        private readonly ordersService: OrdersService,
        configService: ConfigService,
    ) {
        this.adminUrl = configService.get<string>('mail.adminUrl', '');
    }

    sendFromGuest(dto: CreateContactMessageDto): Promise<void> {
        return this.deliver(dto);
    }

    async sendFromAccount(
        dto: CreateAccountContactMessageDto,
        user: AuthenticatedUser,
    ): Promise<void> {
        // `findOneForUser` ném 403/404 nếu đơn không phải của người này — khách không
        // thể gắn tin nhắn vào đơn của người khác để dò mã đơn.
        const order = dto.orderId
            ? await this.ordersService.findOneForUser(dto.orderId, user)
            : undefined;

        await this.deliver(dto, {
            account: { username: user.username },
            order: order
                ? {
                      code: order.code,
                      adminUrl: this.adminUrl ? `${this.adminUrl}/orders/${order.id}` : null,
                  }
                : undefined,
        });
    }

    private async deliver(
        dto: CreateContactMessageDto,
        context: Pick<Parameters<typeof buildContactMail>[0], 'account' | 'order'> = {},
    ): Promise<void> {
        const recipients = await this.recipients();
        if (recipients.length === 0) throw new ServiceUnavailableException(UNAVAILABLE_MESSAGE);

        const sent = await this.mail.send({
            to: recipients,
            ...buildContactMail({
                name: dto.name,
                email: dto.email,
                phone: dto.phone,
                subject: dto.subject,
                message: dto.message,
                ...context,
            }),
            // Nhân viên bấm "Trả lời" là thư đi thẳng tới khách
            replyTo: dto.email,
        });
        if (!sent) throw new ServiceUnavailableException(UNAVAILABLE_MESSAGE);
    }

    /** Hộp thư liên hệ do admin khai; chưa khai thì dùng email hỗ trợ công khai. */
    private async recipients(): Promise<string[]> {
        const { contactNotifyEmails } = await this.notificationSettingsService.get();
        if (contactNotifyEmails.length > 0) return contactNotifyEmails;

        const { supportEmail } = await this.siteSettingsService.get();
        return supportEmail ? [supportEmail] : [];
    }
}
