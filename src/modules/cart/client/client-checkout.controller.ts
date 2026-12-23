import { Body, Controller, Headers, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import {
    ApiCreatedResponse,
    ApiHeader,
    ApiOkResponse,
    ApiOperation,
    ApiTags,
} from '@nestjs/swagger';
import { LogActivity } from '../../../common/decorators/activity-log.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Public } from '../../../common/decorators/public.decorator';
import { RateLimit } from '../../../common/decorators/rate-limit.decorator';
import { PLACE_ORDER_RATE_LIMIT } from '../../orders/enums/order-rate-limit';
import { OptionalJwtAuthGuard } from '../../../common/guards/optional-jwt-auth.guard';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import {
    IDEMPOTENCY_HEADER,
    parseIdempotencyKey,
} from '../../../common/utils/idempotency-key.util';
import { ActivityAction } from '../../activity-logs/enums/activity-action.enum';
import { Order } from '../../orders/entities/order.entity';
import { CheckoutService } from '../application/checkout.service';
import { CheckoutSummaryDto } from './dto/checkout-summary.dto';
import { CheckoutPreviewDto } from '../dto/checkout-preview.dto';
import { PlaceOrderDto } from '../dto/place-order.dto';

/** Xem `ClientCartsController` cho lý do dùng `@Public()` + `OptionalJwtAuthGuard`. */
@ApiTags('Checkout')
@Public()
@UseGuards(OptionalJwtAuthGuard)
@Controller('checkout')
export class ClientCheckoutController {
    constructor(private readonly checkoutService: CheckoutService) {}

    // 200 chứ không phải 201: chỉ tính toán, không tạo gì cả. Dùng POST thay GET
    // vì địa chỉ giao hàng là dữ liệu cá nhân, không nên nằm trên query string
    // (lọt vào log truy cập, lịch sử trình duyệt, referer).
    @Post('preview')
    @HttpCode(HttpStatus.OK)
    @ApiOkResponse({ type: CheckoutSummaryDto })
    @ApiOperation({
        summary: 'Tính tiền đơn hàng từ giỏ (sau khi khách nhập địa chỉ)',
        description:
            'Bắt buộc có `shippingAddress` — đúng luồng "nhập địa chỉ + số điện thoại xong mới ' +
            'hiện thông tin tiền, rồi mới tới nút đặt hàng". Không tạo đơn, không trừ kho.',
    })
    preview(
        @Body() dto: CheckoutPreviewDto,
        @CurrentUser() user?: AuthenticatedUser,
    ): Promise<CheckoutSummaryDto> {
        return this.checkoutService.preview(dto, user);
    }

    @RateLimit(PLACE_ORDER_RATE_LIMIT)
    @Post()
    @LogActivity({ action: ActivityAction.ORDER_PLACED, resource: 'order' })
    @ApiCreatedResponse({ type: Order })
    @ApiHeader({
        name: IDEMPOTENCY_HEADER,
        required: false,
        example: '6f1b8f0e-7c1d-4d5e-9a53-2d0f5c8f9b11',
        description:
            'Mã riêng của lần đặt hàng này. Gửi lại do mất mạng thì GIỮ NGUYÊN mã: server trả ' +
            'về đơn đã tạo thay vì báo giỏ hàng không còn',
    })
    @ApiOperation({
        summary: 'Đặt hàng',
        description:
            'Đơn ra đời với trạng thái `pending` (Chờ xác nhận) và hiện ngay ở trang quản trị. ' +
            'Không đăng nhập vẫn đặt được — khi đó `userId = null`, khách tra cứu bằng `code` ' +
            'của đơn. Giỏ hàng sau đó bị đóng, `GET /carts/:cartId` trả 404.',
    })
    placeOrder(
        @Body() dto: PlaceOrderDto,
        @CurrentUser() user?: AuthenticatedUser,
        @Headers(IDEMPOTENCY_HEADER) idempotencyKey?: string,
    ): Promise<Order> {
        return this.checkoutService.placeOrder(dto, user, parseIdempotencyKey(idempotencyKey));
    }
}
