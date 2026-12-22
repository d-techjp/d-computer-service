import type { IncomingMessage } from 'node:http';
import { Writable } from 'node:stream';
import pino from 'pino';
import {
    isSilentPath,
    levelForStatus,
    REDACTED_PATHS,
    requestProps,
    resolveRequestId,
    stripQuery,
} from './logger.config';

describe('logger.config', () => {
    describe('resolveRequestId', () => {
        it('giữ id hợp lệ client/nginx gửi lên để nối log', () => {
            expect(resolveRequestId('abc-123_x.y')).toBe('abc-123_x.y');
            expect(resolveRequestId(['first-id', 'second'])).toBe('first-id');
        });

        it('sinh id mới khi thiếu hoặc chứa ký tự lạ (chèn rác vào log)', () => {
            const uuid = /^[0-9a-f-]{36}$/;
            expect(resolveRequestId(undefined)).toMatch(uuid);
            expect(resolveRequestId('')).toMatch(uuid);
            expect(resolveRequestId('a b\nfake-log-line')).toMatch(uuid);
            expect(resolveRequestId('x'.repeat(65))).toMatch(uuid);
        });
    });

    it('requestProps gắn userId / apiKey nếu guard đã nhận ra người gọi', () => {
        const req = (extra: object) => extra as IncomingMessage;
        expect(requestProps(req({}))).toEqual({});
        expect(requestProps(req({ user: { id: 'u-1' } }))).toEqual({ userId: 'u-1' });
        expect(requestProps(req({ apiKeyPrefix: 'dcs_live_ab12' }))).toEqual({
            apiKey: 'dcs_live_ab12',
        });
    });

    it('stripQuery bỏ query string có thể chứa token', () => {
        expect(stripQuery('/api/v1/auth/reset?token=secret')).toBe('/api/v1/auth/reset');
        expect(stripQuery('/api/v1/products')).toBe('/api/v1/products');
        expect(stripQuery(undefined)).toBe('');
    });

    it('isSilentPath chỉ tắt log health check', () => {
        expect(isSilentPath('/health')).toBe(true);
        expect(isSilentPath('/health?x=1')).toBe(true);
        expect(isSilentPath('/api/v1/healthy-products')).toBe(false);
        expect(isSilentPath('/api/v1/orders')).toBe(false);
    });

    it('levelForStatus: 5xx/lỗi = error, 4xx = warn, còn lại info', () => {
        expect(levelForStatus(200)).toBe('info');
        expect(levelForStatus(302)).toBe('info');
        expect(levelForStatus(401)).toBe('warn');
        expect(levelForStatus(503)).toBe('error');
        expect(levelForStatus(200, new Error('x'))).toBe('error');
    });

    it('che field nhạy cảm khi lỡ log cả object', () => {
        const lines: string[] = [];
        const sink = new Writable({
            write(chunk: Buffer, _encoding, done) {
                lines.push(chunk.toString());
                done();
            },
        });
        const logger = pino({ redact: { paths: REDACTED_PATHS, censor: '[redacted]' } }, sink);

        logger.info({
            password: 'p1',
            body: { password: 'p2', captchaToken: 't', email: 'a@b.c' },
            req: { headers: { authorization: 'Bearer x', cookie: 'dcs_session=y' } },
        });

        const output = lines.join('');
        for (const secret of ['p1', 'p2', '"t"', 'Bearer x', 'dcs_session=y']) {
            expect(output).not.toContain(secret);
        }
        expect(output).toContain('a@b.c');
    });
});
