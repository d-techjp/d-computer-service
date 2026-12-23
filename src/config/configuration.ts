const toBool = (value: string | undefined, fallback = false): boolean => {
    if (value === undefined) return fallback;
    return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
};

const toInt = (value: string | undefined, fallback: number): number => {
    const parsed = Number.parseInt(value ?? '', 10);
    return Number.isNaN(parsed) ? fallback : parsed;
};

export const BCRYPT_SALT_ROUNDS = 10;

export const configuration = () => ({
    app: {
        env: process.env.NODE_ENV ?? 'development',
        port: toInt(process.env.PORT, 3000),
        apiPrefix: process.env.API_PREFIX ?? 'api',
        apiVersion: process.env.API_VERSION ?? 'v1',
        // Trang Swagger. Để trống thì theo môi trường: production = tắt, còn lại = bật
        docsEnabled: toBool(process.env.SWAGGER_ENABLED, process.env.NODE_ENV !== 'production'),
        // Để trống thì theo môi trường: production = info, còn lại = debug
        logLevel:
            process.env.LOG_LEVEL || (process.env.NODE_ENV === 'production' ? 'info' : 'debug'),
    },
    metrics: {
        // Server /metrics riêng cho Prometheus, KHÔNG publish ra host (khác cổng API public).
        // 0 = tắt.
        port: toInt(process.env.METRICS_PORT, 9464),
    },
    database: {
        url:
            process.env.DB_URL ??
            'postgresql://postgres:postgres@localhost:5432/d_computer_service',
        runMigrations: toBool(process.env.DB_RUN_MIGRATIONS, false),
    },
    jwt: {
        secret: process.env.JWT_SECRET ?? '',
        expiresIn: process.env.JWT_EXPIRES_IN ?? '1d',
        issuer: process.env.JWT_ISSUER ?? 'd-computer-service',
    },
    redis: {
        host: process.env.REDIS_HOST ?? 'localhost',
        port: toInt(process.env.REDIS_PORT, 6379),
    },
    r2: {
        accountId: process.env.R2_ACCOUNT_ID ?? '',
        accessKeyId: process.env.R2_ACCESS_KEY_ID ?? '',
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? '',
        bucket: process.env.R2_BUCKET_NAME ?? '',
        // Domain public để dựng URL trả về client — custom domain của bucket (prod: cdn.d-techjp.com)
        publicUrl: (process.env.R2_PUBLIC_URL ?? '').replace(/\/+$/, ''),
    },
    stripe: {
        secretKey: process.env.STRIPE_SECRET_KEY ?? '',
        webhookSecret: process.env.STRIPE_WEBHOOK_SECRET ?? '',
        checkoutExpiresMinutes: toInt(process.env.STRIPE_CHECKOUT_EXPIRES_MINUTES, 30),
        // Máy POS mặc định của màn bán tại quầy (`tmr_...`). Để trống thì nhân viên chọn máy.
        terminalReaderId: process.env.STRIPE_TERMINAL_READER_ID ?? '',
    },
    auth: {
        // Cloudflare Turnstile — chặn bot ở đăng ký / đăng nhập storefront
        turnstileSecretKey: process.env.TURNSTILE_SECRET_KEY ?? '',
        // OAuth Client ID (Web) — dùng làm `audience` khi xác minh ID token của Google
        googleClientId: process.env.GOOGLE_CLIENT_ID ?? '',
    },
    mail: {
        resendApiKey: process.env.RESEND_API_KEY ?? '',
        // Phải thuộc domain đã xác thực trên Resend, vd "D-Tech <order@d-techjp.com>"
        from: process.env.MAIL_FROM ?? '',
        // Gốc trang quản trị, để email báo đơn mới có link mở thẳng đơn
        adminUrl: (process.env.ADMIN_URL ?? '').replace(/\/+$/, ''),
    },
    storefront: {
        // Stripe chuyển khách về đây sau khi thanh toán xong / bấm quay lại
        url: (process.env.STOREFRONT_URL ?? 'http://localhost:3000').replace(/\/+$/, ''),
    },
    seed: {
        adminUsername: process.env.SEED_ADMIN_USERNAME ?? 'admin',
        adminEmail: process.env.SEED_ADMIN_EMAIL ?? 'admin@dcomputer.local',
        adminPassword: process.env.SEED_ADMIN_PASSWORD ?? 'Admin@123456',
        adminName: process.env.SEED_ADMIN_NAME ?? 'System Administrator',
    },
});

export type AppConfig = ReturnType<typeof configuration>;
