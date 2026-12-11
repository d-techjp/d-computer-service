import type { AttributeValue } from '../entities/attribute-value.entity';
import type { CategoryRefinement } from '../entities/category-refinement.entity';
import type { ProductAttribute } from '../entities/product-attribute.entity';

export interface CategoryChainNode {
    id: string;
    name: string;
}

/** Port persistence của thuộc tính lọc (abstract class = DI token) */
export abstract class ProductAttributesRepository {
    /** Mọi thuộc tính kèm giá trị, sắp theo position rồi tên */
    abstract findAll(): Promise<ProductAttribute[]>;

    abstract findById(id: string): Promise<ProductAttribute | null>;

    /** Tạo thuộc tính cùng các giá trị ban đầu trong một transaction */
    abstract createWithValues(
        data: Partial<ProductAttribute>,
        values: string[],
    ): Promise<ProductAttribute>;

    abstract saveAttribute(attribute: ProductAttribute): Promise<ProductAttribute>;

    abstract deleteAttribute(id: string): Promise<void>;

    abstract findValue(attributeId: string, valueId: string): Promise<AttributeValue | null>;

    abstract nextValuePosition(attributeId: string): Promise<number>;

    abstract saveValue(value: Partial<AttributeValue>): Promise<AttributeValue>;

    abstract deleteValue(id: string): Promise<void>;

    /** Danh mục từ gốc xuống tới chính nó (chưa xoá); rỗng nếu danh mục không tồn tại */
    abstract findCategoryChain(categoryId: string): Promise<CategoryChainNode[]>;

    /** Bộ lọc riêng của các danh mục, kèm thuộc tính + giá trị */
    abstract findRefinements(categoryIds: string[]): Promise<CategoryRefinement[]>;

    /** Thay nguyên bộ lọc riêng của danh mục, thứ tự mảng = position */
    abstract replaceRefinements(categoryId: string, attributeIds: string[]): Promise<void>;

    /** Số id trong danh sách thực sự tồn tại */
    abstract countAttributes(ids: string[]): Promise<number>;

    abstract findValuesByIds(ids: string[]): Promise<AttributeValue[]>;

    /** `undefined` = sản phẩm không tồn tại (hoặc đã xoá) */
    abstract findProductCategoryId(productId: string): Promise<string | null | undefined>;

    abstract findProductValueIds(productId: string): Promise<string[]>;

    /**
     * Product id -> value id nó mang, chỉ tính giá trị của các thuộc tính đã cho
     * (bộ lọc của một danh mục). Dùng để đếm facet cho cả một danh sách sản phẩm.
     */
    abstract findValueIdsByAttributes(attributeIds: string[]): Promise<Map<string, string[]>>;

    abstract replaceProductValues(productId: string, valueIds: string[]): Promise<void>;
}
