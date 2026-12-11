import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ProductAttributesRepository } from '../domain/product-attributes.repository';
import type {
    EffectiveRefinementDto,
    ProductAttributesViewDto,
} from '../dto/refinement-response.dto';

/**
 * Bộ lọc của danh mục (gồm phần thừa kế từ danh mục cha) và giá trị thuộc tính
 * gắn trên từng sản phẩm. Module khác (Build PC, sau này storefront) đọc bộ lọc
 * qua `effectiveFor` để không tự tính lại quy tắc thừa kế.
 */
@Injectable()
export class CategoryRefinementsService {
    constructor(private readonly repository: ProductAttributesRepository) {}

    /**
     * Bộ lọc hiệu lực: của tổ tiên trước (gần gốc nhất trước), rồi của chính danh
     * mục. Thuộc tính đã có ở cha thì bản ở con bị bỏ — mỗi thuộc tính hiện một lần.
     */
    async effectiveFor(categoryId: string): Promise<EffectiveRefinementDto[]> {
        const chain = await this.repository.findCategoryChain(categoryId);
        if (chain.length === 0) throw new NotFoundException('Không tìm thấy danh mục');

        const refinements = await this.repository.findRefinements(chain.map((node) => node.id));
        const seen = new Set<string>();
        const result: EffectiveRefinementDto[] = [];
        for (const node of chain) {
            const own = refinements.filter((refinement) => refinement.categoryId === node.id);
            for (const refinement of own) {
                if (seen.has(refinement.attributeId)) continue;
                seen.add(refinement.attributeId);
                result.push({
                    attribute: refinement.attribute,
                    inheritedFrom: node.id === categoryId ? null : node,
                });
            }
        }
        return result;
    }

    /** Value id theo sản phẩm, giới hạn trong các thuộc tính là bộ lọc đang hiện */
    productValueIds(refinements: EffectiveRefinementDto[]): Promise<Map<string, string[]>> {
        return this.repository.findValueIdsByAttributes(
            refinements.map(({ attribute }) => attribute.id),
        );
    }

    async setOwn(categoryId: string, attributeIds: string[]): Promise<EffectiveRefinementDto[]> {
        const chain = await this.repository.findCategoryChain(categoryId);
        if (chain.length === 0) throw new NotFoundException('Không tìm thấy danh mục');
        if ((await this.repository.countAttributes(attributeIds)) !== attributeIds.length) {
            throw new BadRequestException('Có thuộc tính không tồn tại');
        }
        await this.repository.replaceRefinements(categoryId, attributeIds);
        return this.effectiveFor(categoryId);
    }

    async productView(productId: string): Promise<ProductAttributesViewDto> {
        const categoryId = await this.repository.findProductCategoryId(productId);
        if (categoryId === undefined) throw new NotFoundException('Không tìm thấy sản phẩm');
        return {
            categoryId,
            refinements: categoryId ? await this.effectiveFor(categoryId) : [],
            valueIds: await this.repository.findProductValueIds(productId),
        };
    }

    /**
     * Không bắt giá trị phải thuộc bộ lọc của danh mục hiện tại: đổi danh mục rồi
     * đổi lại thì gán cũ vẫn còn, và admin có thể khai trước khi gắn bộ lọc.
     */
    async setProductValues(
        productId: string,
        valueIds: string[],
    ): Promise<ProductAttributesViewDto> {
        if ((await this.repository.findProductCategoryId(productId)) === undefined) {
            throw new NotFoundException('Không tìm thấy sản phẩm');
        }
        const values = await this.repository.findValuesByIds(valueIds);
        if (values.length !== valueIds.length) {
            throw new BadRequestException('Có giá trị thuộc tính không tồn tại');
        }

        const perAttribute = new Map<string, number>();
        for (const value of values) {
            const count = (perAttribute.get(value.attributeId) ?? 0) + 1;
            perAttribute.set(value.attributeId, count);
            if (count > 1 && !value.attribute.allowMultiple) {
                throw new BadRequestException(
                    `Thuộc tính "${value.attribute.name}" chỉ được chọn một giá trị`,
                );
            }
        }

        await this.repository.replaceProductValues(productId, valueIds);
        return this.productView(productId);
    }
}
