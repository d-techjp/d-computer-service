import { BadRequestException, Injectable } from '@nestjs/common';
import { deriveSkuCode, SKU_RULE } from '../../../common/utils/sku-code.util';
import { BrandsService } from '../../brands/application/brands.service';
import { CategoriesService } from '../../categories/application/categories.service';
import { ProductVariantsRepository } from '../domain/product-variants.repository';

/** Đủ cho 9.999 sản phẩm / cặp danh mục-hãng; vượt thì tự dài thêm, không lỗi */
const SEQUENCE_DIGITS = 4;

export interface SkuSuggestion {
    sku: string;
    /** `{DANH MỤC}-{HÃNG}-` — FE dùng làm tiền tố khi sinh biến thể */
    prefix: string;
    categoryCode: string;
    brandCode: string | null;
}

export interface SkuAvailability {
    sku: string;
    validFormat: boolean;
    available: boolean;
}

/**
 * Gợi ý SKU theo chuẩn `{DANH MỤC}-{HÃNG}-{SỐ THỨ TỰ}` (vd. `MOU-LOGI-0007`),
 * không hãng thì `{DANH MỤC}-{SỐ}`. Chỉ là gợi ý, không giữ chỗ: hai người lấy
 * cùng lúc có thể ra cùng số — unique index SKU chặn người lưu sau, FE xin lại.
 *
 * Mã danh mục/hãng chưa đặt (NULL) thì suy từ slug lúc chạy, để dữ liệu prod
 * khác local vẫn gợi ý được.
 */
@Injectable()
export class SkuSuggestionService {
    constructor(
        private readonly variantsRepository: ProductVariantsRepository,
        private readonly categoriesService: CategoriesService,
        private readonly brandsService: BrandsService,
    ) {}

    async suggest(categoryId: string, brandId?: string): Promise<SkuSuggestion> {
        const category = await this.categoriesService.findOne(categoryId);
        const categoryCode = category.skuCode ?? deriveSkuCode(category.slug);
        if (categoryCode.length < 2) {
            throw new BadRequestException(
                `Danh mục "${category.name}" chưa có mã SKU — đặt mã ở trang Danh mục trước`,
            );
        }

        const brand = brandId ? await this.brandsService.findOne(brandId) : null;
        const brandCode = brand ? (brand.skuCode ?? (deriveSkuCode(brand.slug) || null)) : null;

        const prefix = `${[categoryCode, brandCode].filter(Boolean).join('-')}-`;
        let sequence = this.nextSequence(
            prefix,
            await this.variantsRepository.findSkusByPrefix(prefix),
        );
        let sku = this.format(prefix, sequence);
        // Phòng SKU gõ tay trùng định dạng nhưng nằm ngoài dãy số (hiếm)
        while ((await this.variantsRepository.countBySku(sku)) > 0) {
            sequence += 1;
            sku = this.format(prefix, sequence);
        }
        return { sku, prefix, categoryCode, brandCode };
    }

    async checkAvailability(raw: string): Promise<SkuAvailability> {
        const sku = raw.trim().toUpperCase();
        const validFormat = SKU_RULE.test(sku);
        const available = validFormat && (await this.variantsRepository.countBySku(sku)) === 0;
        return { sku, validFormat, available };
    }

    /** Số lớn nhất đã cấp + 1. `MOU-LOGI-0007-BLK` (biến thể) vẫn tính là số 7. */
    private nextSequence(prefix: string, skus: string[]): number {
        const max = skus.reduce((current, sku) => {
            const match = /^(\d+)(?:-|$)/.exec(sku.slice(prefix.length));
            return match ? Math.max(current, Number(match[1])) : current;
        }, 0);
        return max + 1;
    }

    private format(prefix: string, sequence: number): string {
        return `${prefix}${String(sequence).padStart(SEQUENCE_DIGITS, '0')}`;
    }
}
