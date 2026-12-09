import { Injectable } from '@nestjs/common';
import { SiteSettingsService } from '../../site-settings/application/site-settings.service';
import type { PosShopDto } from '../admin/dto/pos.dto';

/**
 * Thông tin cửa hàng để in 請求書 từ giỏ tại quầy (trước khi có đơn). Trả riêng ở
 * nhóm POS để nhân viên bán hàng in được mà không cần quyền sửa thông tin cửa hàng.
 */
@Injectable()
export class PosShopService {
    constructor(private readonly siteSettingsService: SiteSettingsService) {}

    async get(): Promise<PosShopDto> {
        const settings = await this.siteSettingsService.get();
        return {
            name: settings.companyName,
            phone: settings.phone,
            hotline: settings.hotline,
            address: settings.address,
            invoiceRegistrationNumber: settings.invoiceRegistrationNumber || null,
        };
    }
}
