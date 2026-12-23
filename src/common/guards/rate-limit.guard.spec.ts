import { type ExecutionContext, HttpException, HttpStatus } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type Redis from 'ioredis';
import { RateLimitGuard, type RateLimitRule, resolveClientIp } from './rate-limit.guard';

const RULE: RateLimitRule = { name: 'admin-login', limit: 3, windowSeconds: 600 };

function setup(rule: RateLimitRule | null = RULE, redisDown = false) {
    const counts = new Map<string, number>();
    const redis = {
        multi: () => {
            let key = '';
            const chain = {
                incr: (k: string) => ((key = k), chain),
                expire: () => chain,
                exec: () => {
                    if (redisDown) return Promise.reject(new Error('ECONNREFUSED'));
                    counts.set(key, (counts.get(key) ?? 0) + 1);
                    return Promise.resolve([[null, counts.get(key)]]);
                },
            };
            return chain;
        },
    } as unknown as Redis;
    const reflector = { get: () => rule ?? undefined } as unknown as Reflector;
    const guard = new RateLimitGuard(reflector, redis);
    const call = (ip: string, headers: Record<string, string> = {}) =>
        guard.canActivate({
            getHandler: () => undefined,
            switchToHttp: () => ({ getRequest: () => ({ ip, headers }) }),
        } as unknown as ExecutionContext);
    return { call, counts };
}

describe('RateLimitGuard', () => {
    it('cho qua tới đúng ngưỡng rồi trả 429', async () => {
        const { call } = setup();
        for (let i = 0; i < RULE.limit; i += 1) await expect(call('1.1.1.1')).resolves.toBe(true);

        const blocked = call('1.1.1.1');
        await expect(blocked).rejects.toBeInstanceOf(HttpException);
        await expect(blocked).rejects.toMatchObject({ status: HttpStatus.TOO_MANY_REQUESTS });
    });

    it('đếm riêng từng IP', async () => {
        const { call } = setup();
        for (let i = 0; i < RULE.limit; i += 1) await call('1.1.1.1');

        await expect(call('2.2.2.2')).resolves.toBe(true);
    });

    it('sau Cloudflare thì đếm theo CF-Connecting-IP, không theo IP của Cloudflare', async () => {
        const { call } = setup();
        const cloudflareEdge = '172.64.0.1';
        for (let i = 0; i < RULE.limit; i += 1) {
            await call(cloudflareEdge, { 'cf-connecting-ip': '9.9.9.9' });
        }

        await expect(call(cloudflareEdge, { 'cf-connecting-ip': '8.8.8.8' })).resolves.toBe(true);
        await expect(
            call(cloudflareEdge, { 'cf-connecting-ip': '9.9.9.9' }),
        ).rejects.toBeInstanceOf(HttpException);
    });

    it('route không gắn luật thì không đếm', async () => {
        const { call, counts } = setup(null);

        await expect(call('1.1.1.1')).resolves.toBe(true);
        expect(counts.size).toBe(0);
    });

    it('Redis sập thì cho qua', async () => {
        const { call } = setup(RULE, true);
        for (let i = 0; i < RULE.limit + 5; i += 1) {
            await expect(call('1.1.1.1')).resolves.toBe(true);
        }
    });
});

describe('resolveClientIp', () => {
    it('không có IP nào thì gom vào "unknown" thay vì bỏ qua giới hạn', () => {
        expect(resolveClientIp({ headers: {} } as never)).toBe('unknown');
    });
});
