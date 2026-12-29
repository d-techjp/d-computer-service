import { type ExecutionContext, ForbiddenException } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { RoleCode } from '../enums/role.enum';
import { RolesGuard } from './roles.guard';

function run(route: { isPublic?: boolean; roles?: RoleCode[]; userRole?: string }): boolean {
    const reflector = {
        getAllAndOverride: (key: string) =>
            key === IS_PUBLIC_KEY ? route.isPublic : key === ROLES_KEY ? route.roles : undefined,
    } as unknown as Reflector;
    return new RolesGuard(reflector).canActivate({
        getHandler: () => undefined,
        getClass: () => undefined,
        switchToHttp: () => ({
            getRequest: () => ({ user: route.userRole ? { role: route.userRole } : undefined }),
        }),
    } as unknown as ExecutionContext);
}

describe('RolesGuard', () => {
    it('route @Public() hoặc không gắn @Roles thì cho qua', () => {
        expect(run({ isPublic: true, roles: [RoleCode.ADMIN] })).toBe(true);
        expect(run({ userRole: 'customer' })).toBe(true);
    });

    it('đúng role thì cho qua', () => {
        expect(run({ roles: [RoleCode.ADMIN], userRole: RoleCode.ADMIN })).toBe(true);
    });

    it('sai role, role tự tạo không nằm trong danh sách, hoặc không có user thì 403', () => {
        expect(() => run({ roles: [RoleCode.ADMIN], userRole: 'customer' })).toThrow(
            ForbiddenException,
        );
        expect(() => run({ roles: [RoleCode.ADMIN], userRole: 'kho-hang' })).toThrow(
            ForbiddenException,
        );
        expect(() => run({ roles: [RoleCode.ADMIN] })).toThrow(ForbiddenException);
    });
});
