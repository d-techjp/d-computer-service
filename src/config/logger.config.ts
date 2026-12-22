import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Params } from 'nestjs-pino';
import { stdTimeFunctions } from 'pino';
import type { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';

export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

/** Header request id: nhận từ nginx/client nếu có để nối log hai đầu, trả lại trong response. */
export const REQUEST_ID_HEADER = 'x-request-id';

/** Chỉ nhận id ngắn, ký tự an toàn — header do client tự gửi, không được để nó chèn rác vào log. */
const SAFE_REQUEST_ID = /^[\w.-]{1,64}$/;

/** Không log access cho health check: blackbox + Docker HEALTHCHECK gọi liên tục, chỉ thêm nhiễu. */
const SILENT_PATHS = ['/health'];

/**
 * Field nhạy cảm bị che nếu lỡ lọt vào log (log tay một object, lỗi kèm payload). Header không
 * được log (xem serializer `req`) nhưng vẫn liệt kê để phòng ai đó đổi serializer sau này.
 */
export const REDACTED_PATHS = [
    'req.headers.authorization',
    'req.headers.cookie',
    'req.headers["x-api-key"]',
    'req.headers["stripe-signature"]',
    'res.headers["set-cookie"]',
    'password',
    '*.password',
    '*.currentPassword',
    '*.newPassword',
    '*.captchaToken',
    '*.token',
    '*.accessToken',
    '*.apiKey',
];

export function resolveRequestId(header: string | string[] | undefined): string {
    const value = Array.isArray(header) ? header[0] : header;
    return value && SAFE_REQUEST_ID.test(value) ? value : randomUUID();
}

/** Bỏ query string: có thể chứa token (đặt lại mật khẩu, session Stripe) hay dữ liệu cá nhân. */
export function stripQuery(url: string | undefined): string {
    if (!url) return '';
    const index = url.indexOf('?');
    return index === -1 ? url : url.slice(0, index);
}

export function isSilentPath(url: string | undefined): boolean {
    const path = stripQuery(url);
    return SILENT_PATHS.some((silent) => path === silent || path.startsWith(`${silent}/`));
}

export function levelForStatus(statusCode: number, error?: Error): 'error' | 'warn' | 'info' {
    if (error || statusCode >= 500) return 'error';
    if (statusCode >= 400) return 'warn';
    return 'info';
}

/**
 * Log JSON một dòng/sự kiện để Alloy → Loki tách field được; dev thì in dạng dễ đọc.
 * `pino-pretty` chỉ là devDependency (image prod đã prune) nên chỉ bật đúng ở `development`.
 */
/**
 * Trường gắn thêm vào log của request. pino-http gọi lại lúc response xong: khi đó guard đã gắn
 * `user` (đăng nhập) hoặc `apiKeyPrefix` (máy khách dùng API key, có cả khi bị chặn 403/429).
 */
export function requestProps(req: IncomingMessage): Record<string, string> {
    const { user, apiKeyPrefix } = req as IncomingMessage & {
        user?: AuthenticatedUser;
        apiKeyPrefix?: string;
    };
    return {
        ...(user ? { userId: user.id } : {}),
        ...(apiKeyPrefix ? { apiKey: apiKeyPrefix } : {}),
    };
}

export function buildLoggerParams(env: string, level: LogLevel): Params {
    return {
        pinoHttp: {
            level,
            base: null, // bỏ pid/hostname: Loki đã gắn nhãn container
            timestamp: stdTimeFunctions.isoTime,
            formatters: { level: (label) => ({ level: label }) },
            redact: { paths: REDACTED_PATHS, censor: '[redacted]' },
            genReqId: (req: IncomingMessage, res: ServerResponse) => {
                const id = resolveRequestId(req.headers[REQUEST_ID_HEADER]);
                res.setHeader(REQUEST_ID_HEADER, id);
                return id;
            },
            // Log trong request (Logger của Nest) chỉ kèm reqId, không lặp lại cả object req
            quietReqLogger: true,
            autoLogging: { ignore: (req) => isSilentPath(req.url) },
            customLogLevel: (_req, res, error) => levelForStatus(res.statusCode, error),
            customProps: requestProps,
            serializers: {
                req: (req: { id: unknown; method: string; url: string }) => ({
                    id: req.id,
                    method: req.method,
                    url: stripQuery(req.url),
                }),
                res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
            },
            transport:
                env === 'development'
                    ? {
                          target: 'pino-pretty',
                          options: { singleLine: true, translateTime: 'SYS:HH:MM:ss' },
                      }
                    : undefined,
        },
    };
}
