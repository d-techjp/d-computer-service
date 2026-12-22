import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Order } from '../orders/entities/order.entity';
import { MetricsService } from './application/metrics.service';
import { HttpMetricsMiddleware } from './http-metrics.middleware';
import { MetricsServer } from './infrastructure/metrics.server';
import { OrderMetricsListener } from './order-metrics.listener';

/**
 * Global: gateway ở nhiều module (Stripe, Resend) cần đếm mà không phải import module này
 * từng nơi. Chỉ đọc `Order` nên đăng ký entity thay vì import OrdersModule (tránh vòng import).
 */
@Global()
@Module({
    imports: [TypeOrmModule.forFeature([Order])],
    providers: [MetricsService, MetricsServer, HttpMetricsMiddleware, OrderMetricsListener],
    // HttpMetricsMiddleware gắn ở main.ts (app.use), không qua MiddlewareConsumer: consumer bị
    // Nest gắn global prefix nên bỏ sót request ngoài /api (bot dò /wp-login.php, Swagger).
    exports: [MetricsService, HttpMetricsMiddleware],
})
export class MetricsModule {}
