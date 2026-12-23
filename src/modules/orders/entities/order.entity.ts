import { ApiHideProperty, ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Exclude } from 'class-transformer';
import { Column, Entity, Index, JoinColumn, ManyToOne, OneToMany } from 'typeorm';
import { SoftDeletableEntity } from '../../../common/entities/base.entity';
import { ColumnNumericTransformer } from '../../../common/transformers/numeric.transformer';
import { User } from '../../users/entities/user.entity';
import {
    DEFAULT_ORDER_LOCALE,
    ORDER_LOCALES,
    OrderChannel,
    type OrderLocale,
    OrderSource,
    OrderStatus,
    PaymentMethod,
    PaymentStatus,
} from '../enums/order.enum';
import { OrderItem } from './order-item.entity';

export interface ShippingAddress {
    fullName: string;
    phone: string;
    /** Số nhà, tên đường */
    street: string;
    ward?: string;
    district?: string;
    province: string;
    note?: string;
}

const money = {
    type: 'numeric' as const,
    precision: 14,
    scale: 2,
    default: 0,
    transformer: new ColumnNumericTransformer(),
};

@Entity('orders')
@Index('idx_orders_user_status', ['userId', 'status'])
@Index('idx_orders_created_at', ['createdAt'])
export class Order extends SoftDeletableEntity {
    @ApiProperty({ example: 'DH20260802-0001', description: 'Mã đơn hiển thị cho khách' })
    @Index('uq_orders_code', { unique: true })
    @Column({ type: 'varchar', length: 32 })
    code: string;

    @ApiPropertyOptional({ format: 'uuid', description: 'null nếu đặt hàng không cần tài khoản' })
    @Column({ type: 'uuid', nullable: true })
    userId: string | null;

    @ManyToOne(() => User, (user) => user.orders, { onDelete: 'SET NULL', nullable: true })
    @JoinColumn({ name: 'user_id' })
    user: User | null;

    @ApiProperty({ enum: OrderStatus, default: OrderStatus.PENDING })
    @Column({ type: 'enum', enum: OrderStatus, default: OrderStatus.PENDING })
    status: OrderStatus;

    @ApiProperty({ enum: PaymentStatus, default: PaymentStatus.UNPAID })
    @Column({ type: 'enum', enum: PaymentStatus, default: PaymentStatus.UNPAID })
    paymentStatus: PaymentStatus;

    @ApiProperty({ enum: PaymentMethod, default: PaymentMethod.COD })
    @Column({ type: 'enum', enum: PaymentMethod, default: PaymentMethod.COD })
    paymentMethod: PaymentMethod;

    @ApiProperty({ enum: OrderChannel, default: OrderChannel.ONLINE })
    @Column({ type: 'enum', enum: OrderChannel, default: OrderChannel.ONLINE })
    channel: OrderChannel;

    @ApiProperty({
        enum: OrderSource,
        default: OrderSource.WEBSITE,
        description:
            'Khách đến từ đâu (thống kê). `website` do hệ thống gán cho đơn khách tự đặt; ' +
            'đơn nhân viên lên chọn store / facebook / tiktok / other',
    })
    @Column({ type: 'enum', enum: OrderSource, default: OrderSource.WEBSITE })
    source: OrderSource;

    @ApiProperty({ example: 31980000, description: 'Tổng tiền hàng trước giảm giá và phí ship' })
    @Column(money)
    subtotal: number;

    @ApiProperty({ example: 0 })
    @Column(money)
    discount: number;

    @ApiProperty({ example: 30000 })
    @Column(money)
    shippingFee: number;

    @ApiProperty({
        example: 5000,
        description: 'Phí lắp ráp (đơn tạo từ cấu hình Build PC), 0 với đơn thường',
    })
    @Column(money)
    assemblyFee: number;

    @ApiProperty({
        example: 32010000,
        description: 'subtotal - discount + shippingFee + assemblyFee',
    })
    @Column(money)
    total: number;

    @ApiPropertyOptional({
        example: 'khach@example.com',
        description: 'Email nhận thông báo đơn hàng. null với đơn cũ (trước khi bắt buộc email)',
    })
    @Column({ type: 'varchar', length: 255, nullable: true })
    customerEmail: string | null;

    @ApiProperty({ enum: ORDER_LOCALES, default: DEFAULT_ORDER_LOCALE })
    @Column({ type: 'varchar', length: 5, default: DEFAULT_ORDER_LOCALE })
    locale: OrderLocale;

    @ApiProperty({
        description:
            'Địa chỉ giao hàng (snapshot tại thời điểm đặt). Đơn tại quầy chỉ có tên/điện thoại, ' +
            'các trường địa chỉ để rỗng',
    })
    @Column({ type: 'jsonb' })
    shippingAddress: ShippingAddress;

    @ApiPropertyOptional()
    @Column({ type: 'varchar', length: 500, nullable: true })
    note: string | null;

    @ApiPropertyOptional({ description: 'Lý do huỷ đơn' })
    @Column({ type: 'varchar', length: 500, nullable: true })
    cancelReason: string | null;

    @ApiPropertyOptional()
    @Column({ type: 'timestamptz', nullable: true })
    confirmedAt: Date | null;

    @ApiPropertyOptional()
    @Column({ type: 'timestamptz', nullable: true })
    completedAt: Date | null;

    @ApiPropertyOptional()
    @Column({ type: 'timestamptz', nullable: true })
    cancelledAt: Date | null;

    @ApiPropertyOptional({ description: 'Thời điểm cổng thanh toán online xác nhận đã trả tiền' })
    @Column({ type: 'timestamptz', nullable: true })
    paidAt: Date | null;

    @ApiPropertyOptional({ example: 'cs_test_a1B2c3', description: 'Stripe Checkout Session' })
    @Index('uq_orders_stripe_checkout_session_id', { unique: true })
    @Column({ type: 'varchar', length: 255, nullable: true })
    stripeCheckoutSessionId: string | null;

    @ApiPropertyOptional({
        example: 'pi_3Abc',
        description: 'Stripe PaymentIntent — dùng để mở giao dịch trên Stripe Dashboard',
    })
    @Column({ type: 'varchar', length: 255, nullable: true })
    stripePaymentIntentId: string | null;

    @ApiPropertyOptional({
        format: 'uuid',
        nullable: true,
        description: 'Cấu hình Build PC đã sinh ra đơn này (một cấu hình lên được nhiều đơn)',
    })
    @Column({ type: 'uuid', nullable: true })
    pcBuildId: string | null;

    /**
     * Mã chống tạo trùng do bên gọi cấp (header `Idempotency-Key`). Gửi lại cùng mã
     * thì nhận về chính đơn này — xem `OrdersService.create`. Không lộ ra response.
     */
    @ApiHideProperty()
    @Exclude()
    @Index('uq_orders_idempotency_key', { unique: true, where: '"idempotency_key" IS NOT NULL' })
    @Column({ type: 'varchar', length: 100, nullable: true })
    idempotencyKey: string | null;

    @ApiPropertyOptional({
        format: 'uuid',
        nullable: true,
        description: 'Nhân viên bán (đơn tại quầy). null với đơn online / đơn cũ',
    })
    @Column({ type: 'uuid', nullable: true })
    salesStaffId: string | null;

    @ApiPropertyOptional({
        example: 'Nguyễn Văn A',
        nullable: true,
        description: 'Tên nhân viên bán chụp lúc lên đơn — in lên 請求書 / bill',
    })
    @Column({ type: 'varchar', length: 150, nullable: true })
    salesStaffName: string | null;

    @ApiProperty({ type: () => [OrderItem] })
    @OneToMany(() => OrderItem, (item) => item.order, { cascade: ['insert'], eager: true })
    items: OrderItem[];
}
