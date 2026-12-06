import { Injectable } from '@nestjs/common';
import { SiteSettingsService } from '../../site-settings/application/site-settings.service';
import type { PcBuildInvoiceDto } from '../dto/pc-build-response.dto';
import { PcBuildsService } from './pc-builds.service';

/**
 * Dữ liệu in 請求書 A4 của cấu hình: cấu hình + thông tin cửa hàng. Gom ở backend
 * (giống bill đơn hàng) để nhân viên chỉ có quyền Build PC vẫn in được, không cần
 * quyền sửa thông tin cửa hàng.
 */
@Injectable()
export class PcBuildInvoiceService {
    constructor(
        private readonly pcBuildsService: PcBuildsService,
        private readonly siteSettingsService: SiteSettingsService,
    ) {}

    async build(id: string): Promise<PcBuildInvoiceDto> {
        const [pcBuild, settings] = await Promise.all([
            this.pcBuildsService.findOne(id),
            this.siteSettingsService.get(),
        ]);
        return {
            shop: {
                name: settings.companyName,
                phone: settings.phone,
                hotline: settings.hotline,
                address: settings.address,
                invoiceRegistrationNumber: settings.invoiceRegistrationNumber || null,
            },
            pcBuild,
        };
    }
}
