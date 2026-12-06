import { BadRequestException, ConflictException } from '@nestjs/common';
import { slugify } from './slug.util';

/** Mã ngắn của danh mục / thương hiệu, ghép thành SKU chuẩn `{DANH MỤC}-{HÃNG}-{SỐ}` */
export const SKU_CODE_RULE = /^[A-Z0-9]{2,5}$/;
export const SKU_CODE_MESSAGE = 'Mã SKU gồm 2–5 ký tự A–Z, 0–9';

/**
 * Ký tự cho phép trong SKU. Không dấu cách, không ký tự lạ: SKU được in thành QR
 * trên tem và gõ/quét ở POS, nên phải gõ được trên mọi bàn phím và máy quét.
 */
export const SKU_RULE = /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
export const SKU_MESSAGE =
    'SKU chỉ gồm chữ in hoa A–Z, số 0–9 và dấu gạch ngang giữa các cụm (không dấu cách)';

/** Mã tối đa 4 ký tự khi tự sinh; chừa ký tự thứ 5 cho hậu tố chống trùng */
const DERIVED_LENGTH = 4;
const MAX_DEDUPE_SUFFIX = 9;

/**
 * Gợi ý mã từ tên/slug: tên ngắn giữ nguyên (`MSI`), nhiều từ lấy chữ cái đầu
 * (`cooler-master` → `CM`), một từ dài lấy 4 chữ đầu (`logitech` → `LOGI`).
 * Truyền slug với danh mục tiếng Nhật — slugify bỏ hết kana/kanji.
 */
export function deriveSkuCode(source: string): string {
    const words = slugify(source).split('-').filter(Boolean);
    const joined = words.join('').toUpperCase();
    if (joined.length <= DERIVED_LENGTH) return joined;
    if (words.length > 1) {
        return words
            .map((word) => word[0])
            .join('')
            .toUpperCase()
            .slice(0, DERIVED_LENGTH);
    }
    return joined.slice(0, DERIVED_LENGTH);
}

/**
 * Chốt mã cho một danh mục/thương hiệu. Admin tự đặt thì trùng là lỗi; để trống
 * thì tự sinh và nối 2..9 nếu trùng (`LOGI` → `LOGI2`).
 */
export async function resolveSkuCode(
    requested: string | undefined,
    source: string,
    countByCode: (code: string) => Promise<number>,
): Promise<string> {
    if (requested) {
        if ((await countByCode(requested)) > 0) {
            throw new ConflictException(`Mã SKU ${requested} đã được dùng`);
        }
        return requested;
    }

    const base = deriveSkuCode(source);
    if (base.length < 2) {
        throw new BadRequestException('Không tự sinh được mã SKU — hãy nhập mã 2–5 ký tự');
    }
    if ((await countByCode(base)) === 0) return base;
    for (let suffix = 2; suffix <= MAX_DEDUPE_SUFFIX; suffix += 1) {
        const candidate = `${base}${suffix}`;
        if ((await countByCode(candidate)) === 0) return candidate;
    }
    throw new ConflictException(`Mã SKU ${base} đã dùng hết hậu tố — hãy nhập mã khác`);
}
