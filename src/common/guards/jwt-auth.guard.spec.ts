import { type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { JwtAuthGuard } from './jwt-auth.guard';
import { OptionalJwtAuthGuard } from './optional-jwt-auth.guard';

const context = {
    getHandler: () => undefined,
    getClass: () => undefined,
} as unknown as ExecutionContext;

/** `super.canActivate` của cả hai guard: lớp passport do `AuthGuard('jwt')` sinh ra */
const passportCanActivate = (guard: object) =>
    jest.spyOn(Object.getPrototypeOf(Object.getPrototypeOf(guard)), 'canActivate');

afterEach(() => jest.restoreAllMocks());

describe('JwtAuthGuard', () => {
    const guardFor = (isPublic: boolean) =>
        new JwtAuthGuard({ getAllAndOverride: () => isPublic } as unknown as Reflector);

    it('route @Public() thì không chạy passport', () => {
        const guard = guardFor(true);
        const passport = passportCanActivate(guard);

        expect(guard.canActivate(context)).toBe(true);
        expect(passport).not.toHaveBeenCalled();
    });

    it('route thường thì giao cho passport quyết định', async () => {
        const guard = guardFor(false);
        const passport = passportCanActivate(guard).mockResolvedValue(false);

        await expect(guard.canActivate(context)).resolves.toBe(false);
        expect(passport).toHaveBeenCalledTimes(1);
    });

    it('không có user thì 401, phân biệt token hết hạn', () => {
        const guard = guardFor(false);
        const expired = Object.assign(new Error('jwt expired'), { name: 'TokenExpiredError' });

        expect(() => guard.handleRequest(null, null, undefined)).toThrow(UnauthorizedException);
        expect(() => guard.handleRequest(null, null, expired)).toThrow('Token đã hết hạn');
    });

    it('lỗi từ strategy (token đã bị thu hồi) thì ném nguyên lỗi đó', () => {
        const revoked = new UnauthorizedException('Phiên đăng nhập đã bị thu hồi');

        expect(() => guardFor(false).handleRequest(revoked, { id: 'u-1' }, undefined)).toThrow(
            revoked,
        );
    });

    it('có user hợp lệ thì trả user', () => {
        const user = { id: 'u-1' };

        expect(guardFor(false).handleRequest(null, user, undefined)).toBe(user);
    });
});

describe('OptionalJwtAuthGuard', () => {
    it('token hỏng / đã thu hồi (passport ném lỗi) thì vẫn cho đi tiếp như khách vãng lai', async () => {
        const guard = new OptionalJwtAuthGuard();
        passportCanActivate(guard).mockRejectedValue(new UnauthorizedException());

        await expect(guard.canActivate(context)).resolves.toBe(true);
    });

    it('không có user thì trả undefined thay vì ném 401', () => {
        const guard = new OptionalJwtAuthGuard();
        const user = { id: 'u-1' };

        expect(guard.handleRequest(new Error('no token'), false)).toBeUndefined();
        expect(guard.handleRequest(null, user)).toBe(user);
    });
});
