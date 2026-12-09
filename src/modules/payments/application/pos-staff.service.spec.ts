import type { UsersService } from '../../users/application/users.service';
import { PosStaffService } from './pos-staff.service';

// UsersService kéo theo bcrypt / Redis — spec này chỉ cần hai hàm giả
jest.mock('../../users/application/users.service', () => ({ UsersService: class {} }));

function setup() {
    const usersService = {
        findActiveStaff: jest.fn((id: string) =>
            Promise.resolve({ id, fullName: `Tên ${id}`, username: 'u' }),
        ),
        listActiveStaff: jest
            .fn()
            .mockResolvedValue([{ id: 's-1', fullName: 'An', username: 'an', email: 'an@x.jp' }]),
    };
    const service = new PosStaffService(usersService as unknown as UsersService);
    return { service, usersService };
}

describe('PosStaffService', () => {
    it('không chọn nhân viên bán thì lấy tài khoản đang đăng nhập', async () => {
        const { service, usersService } = setup();
        await expect(service.resolve(undefined, 'actor-1')).resolves.toEqual({
            id: 'actor-1',
            name: 'Tên actor-1',
        });
        expect(usersService.findActiveStaff).toHaveBeenCalledWith('actor-1');
    });

    it('chọn nhân viên khác thì kiểm tra và chụp tên người đó', async () => {
        const { service, usersService } = setup();
        await expect(service.resolve('staff-2', 'actor-1')).resolves.toEqual({
            id: 'staff-2',
            name: 'Tên staff-2',
        });
        expect(usersService.findActiveStaff).toHaveBeenCalledWith('staff-2');
    });

    it('danh sách chỉ trả id + tên, không lộ email/username', async () => {
        const { service } = setup();
        await expect(service.list()).resolves.toEqual([{ id: 's-1', fullName: 'An' }]);
    });
});
