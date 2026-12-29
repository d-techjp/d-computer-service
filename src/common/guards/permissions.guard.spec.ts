import { type ExecutionContext, ForbiddenException } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { UserPermissionsService } from '../../modules/rbac/user-permissions.service';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { PERMISSIONS_KEY } from '../decorators/require-permissions.decorator';
import { PermissionCode } from '../enums/permission.enum';
import { PermissionsGuard } from './permissions.guard';

// Spec chỉ cần `getByRoleCode` giả; module thật kéo theo Redis / TypeORM
jest.mock('../../modules/rbac/user-permissions.service', () => ({
    UserPermissionsService: class {},
}));

function setup(route: {
    isPublic?: boolean;
    required?: PermissionCode[];
    role?: string;
    granted?: PermissionCode[];
}) {
    const reflector = {
        getAllAndOverride: (key: string) =>
            key === IS_PUBLIC_KEY
                ? route.isPublic
                : key === PERMISSIONS_KEY
                  ? route.required
                  : undefined,
    } as unknown as Reflector;
    const getByRoleCode = jest.fn().mockResolvedValue(route.granted ?? []);
    const guard = new PermissionsGuard(reflector, {
        getByRoleCode,
    } as unknown as UserPermissionsService);
    const context = {
        getHandler: () => undefined,
        getClass: () => undefined,
        switchToHttp: () => ({
            getRequest: () => ({ user: route.role ? { id: 'u-1', role: route.role } : undefined }),
        }),
    } as unknown as ExecutionContext;
    return { run: () => guard.canActivate(context), getByRoleCode };
}

describe('PermissionsGuard', () => {
    it('route @Public() thì cho qua, không tra quyền', async () => {
        const { run, getByRoleCode } = setup({
            isPublic: true,
            required: [PermissionCode.ORDERS_MANAGE],
        });

        await expect(run()).resolves.toBe(true);
        expect(getByRoleCode).not.toHaveBeenCalled();
    });

    it('route không gắn @RequirePermissions thì chỉ cần đăng nhập', async () => {
        const { run, getByRoleCode } = setup({ role: 'customer' });

        await expect(run()).resolves.toBe(true);
        expect(getByRoleCode).not.toHaveBeenCalled();
    });

    it('có một trong các quyền yêu cầu là đủ', async () => {
        const { run, getByRoleCode } = setup({
            role: 'staff',
            required: [PermissionCode.INVENTORY_MANAGE, PermissionCode.ORDERS_MANAGE],
            granted: [PermissionCode.ORDERS_MANAGE],
        });

        await expect(run()).resolves.toBe(true);
        expect(getByRoleCode).toHaveBeenCalledWith('staff');
    });

    it('thiếu quyền thì 403', async () => {
        const { run } = setup({
            role: 'customer',
            required: [PermissionCode.ORDERS_MANAGE],
            granted: [PermissionCode.INVENTORY_MANAGE],
        });

        await expect(run()).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('route cần quyền mà request không có user thì 403, không mở cửa', async () => {
        const { run } = setup({ required: [PermissionCode.ORDERS_MANAGE] });

        await expect(run()).rejects.toBeInstanceOf(ForbiddenException);
    });
});
