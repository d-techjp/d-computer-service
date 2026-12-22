import { ClassSerializerInterceptor, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { LoggerModule } from 'nestjs-pino';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { PermissionsGuard } from './common/guards/permissions.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { ActivityLogInterceptor } from './common/interceptors/activity-log.interceptor';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { configuration } from './config/configuration';
import { envValidationSchema } from './config/env.validation';
import { buildLoggerParams, type LogLevel } from './config/logger.config';
import { buildDataSourceOptions, type DatabaseConfig } from './config/typeorm.config';
import { ActivityLogsModule } from './modules/activity-logs/activity-logs.module';
import { ApiKeysModule } from './modules/api-keys/api-keys.module';
import { ArticlesModule } from './modules/articles/articles.module';
import { NotificationSettingsModule } from './modules/notification-settings/notification-settings.module';
import { PaymentSettingsModule } from './modules/payment-settings/payment-settings.module';
import { CustomerAddressesModule } from './modules/customer-addresses/customer-addresses.module';
import { PagesModule } from './modules/pages/pages.module';
import { PcBuildsModule } from './modules/pc-builds/pc-builds.module';
import { ProductAttributesModule } from './modules/product-attributes/product-attributes.module';
import { AuthModule } from './modules/auth/auth.module';
import { BrandsModule } from './modules/brands/brands.module';
import { CarouselsModule } from './modules/carousels/carousels.module';
import { CartModule } from './modules/cart/cart.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { HealthModule } from './modules/health/health.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { ContactModule } from './modules/contact/contact.module';
import { MailModule } from './modules/mail/mail.module';
import { MetricsModule } from './modules/metrics/metrics.module';
import { OrdersModule } from './modules/orders/orders.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { ProductsModule } from './modules/products/products.module';
import { RbacModule } from './modules/rbac/rbac.module';
import { SiteSettingsModule } from './modules/site-settings/site-settings.module';
import { SyncModule } from './modules/sync/sync.module';
import { TiktokVideosModule } from './modules/tiktok-videos/tiktok-videos.module';
import { UploadsModule } from './modules/uploads/uploads.module';
import { UsersModule } from './modules/users/users.module';
import { RedisModule } from './redis/redis.module';

@Module({
    imports: [
        ConfigModule.forRoot({
            isGlobal: true,
            cache: true,
            load: [configuration],
            validationSchema: envValidationSchema,
            validationOptions: { abortEarly: false },
        }),
        LoggerModule.forRootAsync({
            inject: [ConfigService],
            useFactory: (configService: ConfigService) =>
                buildLoggerParams(
                    configService.get<string>('app.env', 'development'),
                    configService.get<LogLevel>('app.logLevel', 'info'),
                ),
        }),
        TypeOrmModule.forRootAsync({
            inject: [ConfigService],
            useFactory: (configService: ConfigService) => ({
                ...buildDataSourceOptions(configService.getOrThrow<DatabaseConfig>('database')),
                autoLoadEntities: true,
                migrationsRun: configService.get<boolean>('database.runMigrations', false),
            }),
        }),

        RedisModule,
        EventEmitterModule.forRoot(),
        MetricsModule,

        ActivityLogsModule,
        AuthModule,
        RbacModule,
        UsersModule,
        CategoriesModule,
        BrandsModule,
        ProductsModule,
        InventoryModule,
        CarouselsModule,
        TiktokVideosModule,
        SiteSettingsModule,
        NotificationSettingsModule,
        PaymentSettingsModule,
        CustomerAddressesModule,
        ArticlesModule,
        PagesModule,
        ProductAttributesModule,
        PcBuildsModule,
        OrdersModule,
        CartModule,
        PaymentsModule,
        MailModule,
        ContactModule,
        DashboardModule,
        UploadsModule,
        ApiKeysModule,
        SyncModule,
        HealthModule,
    ],
    providers: [
        // Thứ tự quan trọng: xác thực trước, phân quyền sau.
        // RolesGuard giữ lại cho các route còn khai báo `@Roles(...)`; route mới
        // dùng `@RequirePermissions(...)` để role tự tạo cũng phân quyền được.
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: APP_GUARD, useClass: PermissionsGuard },

        // Interceptor đăng ký trước = lớp ngoài cùng. Chiều response đi từ trong ra:
        // ClassSerializer (ẩn field @Exclude) -> ActivityLog (thấy entity gốc) -> Transform (bọc envelope)
        { provide: APP_INTERCEPTOR, useClass: TransformInterceptor },
        { provide: APP_INTERCEPTOR, useClass: ActivityLogInterceptor },
        { provide: APP_INTERCEPTOR, useClass: ClassSerializerInterceptor },

        { provide: APP_FILTER, useClass: AllExceptionsFilter },
    ],
})
export class AppModule {}
