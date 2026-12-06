import { Injectable, NotFoundException } from '@nestjs/common';
import { ProductVariantsRepository } from '../domain/product-variants.repository';
import type { ProductVariant } from '../entities/product-variant.entity';

/**
 * Tra một biến thể theo mã quét được (QR trên tem in từ SKU, hoặc mã vạch JAN in
 * sẵn trên hộp hàng). Máy quét USB "gõ" mã như bàn phím nên chuỗi có thể dính
 * khoảng trắng / chữ thường — chuẩn hoá giống `toUpperTrimmed` lúc lưu SKU/barcode.
 *
 * SKU được ưu tiên trước barcode: tem do cửa hàng in luôn mang SKU, còn barcode
 * chỉ là mã của nhà sản xuất nên hiếm khi (nhưng không phải không thể) trùng chuỗi.
 */
@Injectable()
export class VariantLookupService {
    constructor(private readonly variantsRepository: ProductVariantsRepository) {}

    async findByCode(rawCode: string): Promise<ProductVariant> {
        const code = rawCode.trim().toUpperCase();
        const variant =
            (await this.variantsRepository.findBySku(code)) ??
            (await this.variantsRepository.findByBarcode(code));
        if (!variant) throw new NotFoundException(`Không tìm thấy sản phẩm với mã ${code}`);
        return variant;
    }
}
