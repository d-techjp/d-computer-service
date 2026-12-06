import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { ProductVariant } from '../../products/entities/product-variant.entity';
import { ProductStatus, ProductType } from '../../products/entities/product.entity';
import { PcBuildsRepository } from '../domain/pc-builds.repository';
import type { PcBuildItemInputDto } from '../dto/create-pc-build.dto';
import type {
    PcBuildComponentDto,
    PcBuildItemDetailDto,
    PcBuildItemLiveDto,
    PcBuildSlotDto,
} from '../dto/pc-build-response.dto';
import type { PcBuildItem } from '../entities/pc-build-item.entity';
import {
    PC_BUILD_SLOTS,
    type PcBuildSlot,
    SLOT_ORDER,
    slotOfCategoryCode,
} from '../enums/pc-build-slot.enum';

/** Danh mục của sản phẩm hoặc danh mục cha mang mã của nhóm nào thì thuộc nhóm đó */
export function slotOfVariant(variant: ProductVariant): PcBuildSlot | undefined {
    const category = variant.product?.category;
    return slotOfCategoryCode(category?.skuCode) ?? slotOfCategoryCode(category?.parent?.skuCode);
}

/**
 * Phần "linh kiện" của Build PC: kiểm tra biến thể gửi lên, suy ra nhóm, chụp
 * snapshot giá/tên, và đối chiếu snapshot với giá/tồn hiện tại khi xem lại.
 */
@Injectable()
export class PcBuildComponentsService {
    constructor(private readonly repository: PcBuildsRepository) {}

    async listSlots(): Promise<PcBuildSlotDto[]> {
        const ids = await this.repository.findCategoryIdsByCodes(
            PC_BUILD_SLOTS.map((definition) => definition.categoryCode),
        );
        return PC_BUILD_SLOTS.map((definition) => ({
            ...definition,
            categoryId: ids.get(definition.categoryCode) ?? null,
        }));
    }

    /** Tra linh kiện theo mã quét, từ chối ngay nếu không dùng được trong Build PC */
    async lookup(code: string): Promise<PcBuildComponentDto> {
        const variant = await this.repository.findComponentByCode(code);
        if (!variant) throw new NotFoundException(`Không tìm thấy sản phẩm với mã ${code}`);
        this.assertUsable(variant, code);
        return {
            ...this.liveOf(variant),
            variantId: variant.id,
            slot: slotOfVariant(variant) as PcBuildSlot,
            sku: variant.sku,
            productName: variant.product.name,
            variantName: this.variantNameOf(variant),
        };
    }

    /**
     * Biến danh sách gửi lên thành các dòng snapshot, sắp theo thứ tự nhóm (giữ
     * thứ tự gửi lên trong cùng nhóm). Giá luôn là giá hiện tại ở server.
     */
    async resolveItems(inputs: PcBuildItemInputDto[]): Promise<Partial<PcBuildItem>[]> {
        const ids = inputs.map((input) => input.variantId);
        if (new Set(ids).size !== ids.length) {
            throw new BadRequestException('Một linh kiện bị chọn trùng — hãy tăng số lượng');
        }

        const variants = new Map(
            (await this.repository.findComponentVariants(ids)).map((v) => [v.id, v]),
        );
        const resolved = inputs.map((input, index) => {
            const variant = this.assertUsable(variants.get(input.variantId), input.variantId);
            return { input, variant, slot: slotOfVariant(variant) as PcBuildSlot, index };
        });

        resolved.sort(
            (a, b) =>
                (SLOT_ORDER.get(a.slot) ?? 0) - (SLOT_ORDER.get(b.slot) ?? 0) || a.index - b.index,
        );
        return resolved.map(({ input, variant, slot }, position) => ({
            slot,
            variantId: variant.id,
            productName: variant.product.name,
            variantName: this.variantNameOf(variant),
            sku: variant.sku,
            unitPrice: Math.round(variant.price),
            quantity: input.quantity,
            position,
        }));
    }

    /** Gắn giá/tồn hiện tại vào từng dòng đã lưu để màn hình cảnh báo thiếu hàng, đổi giá */
    async withLiveState(items: PcBuildItem[]): Promise<PcBuildItemDetailDto[]> {
        const ids = items.map((item) => item.variantId).filter((id): id is string => !!id);
        const variants = new Map(
            (await this.repository.findComponentVariants(ids)).map((v) => [v.id, v]),
        );

        return items.map((item) => {
            const variant = item.variantId ? variants.get(item.variantId) : undefined;
            const live = variant ? this.liveOf(variant) : null;
            return {
                ...item,
                live,
                priceChanged: !!live && Math.round(live.price) !== Math.round(item.unitPrice),
                shortage: !!live && live.trackInventory && live.stock < item.quantity,
            };
        });
    }

    private variantNameOf(variant: ProductVariant): string {
        return variant.name === variant.product.name ? '' : variant.name;
    }

    private liveOf(variant: ProductVariant): PcBuildItemLiveDto {
        return {
            price: Math.round(variant.price),
            stock: variant.stock,
            trackInventory: variant.trackInventory,
            sellable: variant.isActive && variant.product.status === ProductStatus.ACTIVE,
            thumbnail: variant.thumbnail ?? variant.product.thumbnail ?? null,
        };
    }

    private assertUsable(variant: ProductVariant | undefined, id: string): ProductVariant {
        if (!variant) throw new BadRequestException(`Không tìm thấy linh kiện ${id}`);
        if (variant.product.productType !== ProductType.STANDARD) {
            throw new BadRequestException(
                `${variant.sku}: chỉ chọn được hàng thường, không chọn combo hay dịch vụ`,
            );
        }
        if (!slotOfVariant(variant)) {
            throw new BadRequestException(
                `${variant.sku} không thuộc nhóm linh kiện nào (CPU, Mainboard, RAM…)`,
            );
        }
        return variant;
    }
}
