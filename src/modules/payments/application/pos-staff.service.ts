import { Injectable } from '@nestjs/common';
import { UsersService } from '../../users/application/users.service';
import type { PosStaffDto } from '../admin/dto/pos.dto';

export interface SalesStaff {
    id: string;
    name: string;
}

/**
 * Nhân viên bán của đơn tại quầy (DT-10). Mặc định là người đang đăng nhập; FE
 * cho đổi khi một người bán mà người khác bấm máy. Tên được chụp vào đơn để
 * 請求書 / bill in lại vẫn đúng người đã bán.
 */
@Injectable()
export class PosStaffService {
    constructor(private readonly usersService: UsersService) {}

    async list(): Promise<PosStaffDto[]> {
        const staff = await this.usersService.listActiveStaff();
        return staff.map((user) => ({ id: user.id, fullName: user.fullName }));
    }

    async resolve(salesStaffId: string | undefined, actorId: string): Promise<SalesStaff> {
        const user = await this.usersService.findActiveStaff(salesStaffId ?? actorId);
        return { id: user.id, name: user.fullName };
    }
}
