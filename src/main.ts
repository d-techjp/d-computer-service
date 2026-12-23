import { Logger, ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule } from '@nestjs/swagger';
import compression from 'compression';
import helmet from 'helmet';
import { Logger as PinoLogger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { HttpMetricsMiddleware } from './modules/metrics/http-metrics.middleware';
import { API_AUDIENCES, createOpenApiDocument, pickAudience } from './swagger.config';

async function bootstrap(): Promise<void> {
    const app = await NestFactory.create<NestExpressApplication>(AppModule, {
        bufferLogs: true,
        // Giữ thêm bản Buffer gốc ở `req.rawBody` — webhook Stripe xác thực chữ ký trên đó
        rawBody: true,
    });
    // Mọi Logger của Nest ghi qua pino (JSON + reqId); log lúc boot đã được buffer ở trên
    app.useLogger(app.get(PinoLogger));

    // Đo mọi request kể cả 404 ngoài /api — đăng ký đầu tiên để thời gian đo gồm cả helmet/CORS
    const httpMetrics = app.get(HttpMetricsMiddleware);
    app.use(httpMetrics.use.bind(httpMetrics));

    const config = app.get(ConfigService);
    const port = config.get<number>('app.port', 3000);
    const apiPrefix = config.get<string>('app.apiPrefix', 'api');
    const apiVersion = config.get<string>('app.apiVersion', 'v1');

    app.use(helmet());
    app.use(compression());
    app.set('trust proxy', 1); // lấy đúng client IP khi chạy sau reverse proxy

    // Trang quản trị gọi API khác origin bằng header Authorization, không cần cookie.
    // `credentials: false` để site khác không bao giờ đọc được response kèm cookie
    // phiên storefront (cookie đó chỉ dùng cùng origin, qua nginx).
    app.enableCors({
        origin: true,
        credentials: false,
    });

    app.setGlobalPrefix(apiPrefix, { exclude: ['health'] });
    app.enableVersioning({
        type: VersioningType.URI,
        defaultVersion: apiVersion.replace(/^v/, ''),
        prefix: 'v',
    });

    app.useGlobalPipes(
        new ValidationPipe({
            whitelist: true, // loại field không khai báo trong DTO
            forbidNonWhitelisted: true, // báo lỗi nếu client gửi field lạ
            transform: true,
            transformOptions: { enableImplicitConversion: false },
        }),
    );

    app.enableShutdownHooks();

    // Tài liệu tách biệt để mỗi bên (storefront, quản trị, sổ bán hàng) chỉ thấy API của mình.
    // Production mặc định tắt: trang này liệt kê toàn bộ API quản trị cho bất kỳ ai mở link.
    // Cần cho đối tác xem thì bật `SWAGGER_ENABLED=true`.
    const docsEnabled = config.get<boolean>('app.docsEnabled', false);
    if (docsEnabled) {
        const document = createOpenApiDocument(app);
        for (const audience of API_AUDIENCES) {
            SwaggerModule.setup(
                `${apiPrefix}/docs/${audience}`,
                app,
                pickAudience(document, audience),
                { swaggerOptions: { persistAuthorization: true } },
            );
        }
    }

    await app.listen(port);

    const logger = new Logger('Bootstrap');
    // Không chặn boot: production đang chạy với khoá hiện có, từ chối khởi động là sập cả shop
    if (
        config.get<string>('app.env') === 'production' &&
        config.get<string>('jwt.secret', '').length < 32
    ) {
        logger.warn(
            'JWT_SECRET ngắn hơn 32 ký tự — nên thay bằng chuỗi ngẫu nhiên dài hơn (đổi là mọi người phải đăng nhập lại)',
        );
    }
    logger.log(`Server chạy tại http://localhost:${port}/${apiPrefix}/${apiVersion}`);
    if (docsEnabled) {
        for (const audience of API_AUDIENCES) {
            logger.log(
                `Swagger ${audience}: http://localhost:${port}/${apiPrefix}/docs/${audience}`,
            );
        }
    }
}

void bootstrap();
