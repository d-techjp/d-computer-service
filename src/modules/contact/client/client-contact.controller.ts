import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Public } from '../../../common/decorators/public.decorator';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { TurnstileGuard } from '../../auth/guards/turnstile.guard';
import { ContactService } from '../application/contact.service';
import {
    CreateAccountContactMessageDto,
    CreateContactMessageDto,
} from './dto/create-contact-message.dto';

/**
 * Trả một body nhỏ thay vì 204: BFF của storefront coi response không có envelope
 * `{ success, data }` là lỗi.
 */
interface ContactReceipt {
    sent: true;
}
const SENT: ContactReceipt = { sent: true };

/**
 * Hai route thay vì một route "đăng nhập tuỳ chọn": route `@Public()` không đọc JWT,
 * nên không thể tin `orderId` gửi lên đó. Chọn đơn hàng chỉ có ở route cần đăng nhập.
 */
@ApiTags('Contact')
@Controller('contact')
export class ClientContactController {
    constructor(private readonly contactService: ContactService) {}

    @Public()
    @UseGuards(TurnstileGuard)
    @Post()
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: 'Gửi tin nhắn liên hệ tới cửa hàng (khách vãng lai)',
        description:
            'Bắt buộc `captchaToken` (Cloudflare Turnstile). Tin nhắn được chuyển thành email ' +
            'tới hộp thư liên hệ của cửa hàng; trả 503 nếu không gửi được.',
    })
    async send(@Body() dto: CreateContactMessageDto): Promise<ContactReceipt> {
        await this.contactService.sendFromGuest(dto);
        return SENT;
    }

    @UseGuards(TurnstileGuard)
    @Post('account')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: 'Gửi tin nhắn liên hệ khi đã đăng nhập, có thể gắn một đơn hàng của mình',
        description: 'Bắt buộc `captchaToken`. `orderId` phải là đơn của người đang đăng nhập.',
    })
    async sendFromAccount(
        @Body() dto: CreateAccountContactMessageDto,
        @CurrentUser() user: AuthenticatedUser,
    ): Promise<ContactReceipt> {
        await this.contactService.sendFromAccount(dto, user);
        return SENT;
    }
}
