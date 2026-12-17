import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { ProductVariantsRepository } from '../domain/product-variants.repository';

interface BarcodeInput {
    /** Có khi sửa biến thể đã tồn tại — để không tự báo trùng với chính nó */
    id?: string;
    barcode?: string | null;
}

/**
 * Kiểm trùng mã vạch TRƯỚC khi ghi. Unique index ở DB vẫn chặn được, nhưng báo lỗi
 * chung chung và chỉ nổ sau khi `clearDefaultFlag` đã chạy — sản phẩm mất cờ mặc định.
 */
@Injectable()
export class VariantBarcodeService {
    constructor(private readonly variantsRepository: ProductVariantsRepository) {}

    async assertAvailable(inputs: BarcodeInput[]): Promise<void> {
        const seen = new Set<string>();
        for (const { id, barcode } of inputs) {
            if (!barcode) continue;
            if (seen.has(barcode)) {
                throw new BadRequestException(`Mã vạch ${barcode} bị nhập cho hai phiên bản`);
            }
            seen.add(barcode);

            const owner = await this.variantsRepository.findBarcodeOwner(barcode, id);
            if (!owner) continue;
            const where = owner.product ? '' : ', thuộc sản phẩm đã xoá';
            throw new ConflictException(`Mã vạch ${barcode} đã dùng cho SKU ${owner.sku}${where}`);
        }
    }
}
