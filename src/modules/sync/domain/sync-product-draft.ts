import { BadRequestException } from '@nestjs/common';
import type { SyncAttributeDto, SyncCategoryDto } from '../dto/sync-reference.dto';

interface CategoryNode {
    id: string;
    name: string;
    parentId: string | null;
    children: CategoryNode[];
}

/** Trải cây danh mục thành danh sách phẳng kèm đường dẫn, để bot phân biệt tên trùng. */
export const flattenCategories = (
    nodes: CategoryNode[],
    parentPath: string[] = [],
): SyncCategoryDto[] =>
    nodes.flatMap(({ id, name, parentId, children }) => {
        const path = [...parentPath, name];
        return [
            { id, name, parentId, path: path.join(' > ') },
            ...flattenCategories(children, path),
        ];
    });

/**
 * Kiểm giá trị bộ lọc bot chọn và trả các thuộc tính còn trống. Chặt hơn trang quản
 * trị (cho gán cả giá trị ngoài danh mục): bot chọn lạc danh mục thì phải báo ngay.
 */
export const findMissingAttributes = (
    attributes: SyncAttributeDto[],
    valueIds: string[],
): SyncAttributeDto[] => {
    const selected = new Set(valueIds);
    const missing: SyncAttributeDto[] = [];
    let matched = 0;
    for (const attribute of attributes) {
        const count = attribute.values.filter((value) => selected.has(value.id)).length;
        if (count > 1 && !attribute.allowMultiple) {
            throw new BadRequestException(
                `Thuộc tính "${attribute.name}" chỉ được chọn một giá trị`,
            );
        }
        if (count === 0) missing.push(attribute);
        matched += count;
    }
    if (matched !== selected.size) {
        throw new BadRequestException(
            'attributeValueIds có giá trị không thuộc bộ lọc của danh mục này',
        );
    }
    return missing;
};

const HTML_ESCAPES: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
};

/** Storefront hiện mô tả như HTML nên chữ từ bên ngoài phải được vô hiệu hoá thẻ. */
export const toDescriptionHtml = (text: string): string =>
    text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => `<p>${line.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char])}</p>`)
        .join('');
