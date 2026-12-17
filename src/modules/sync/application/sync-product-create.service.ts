import { createHash } from 'node:crypto';
import { ConflictException, Injectable } from '@nestjs/common';
import { slugify } from '../../../common/utils/slug.util';
import { BrandsService } from '../../brands/application/brands.service';
import { ProductsService } from '../../products/application/products.service';
import { SkuSuggestionService } from '../../products/application/sku-suggestion.service';
import { ProductStatus } from '../../products/entities/product.entity';
import { UploadFolder } from '../../uploads/constants/upload.constants';
import { UploadsService } from '../../uploads/uploads.service';
import { findMissingAttributes, toDescriptionHtml } from '../domain/sync-product-draft';
import { type NewSyncProduct, SyncWriteRepository } from '../domain/sync-write.repository';
import type { CreatedSyncProductDto, CreateSyncProductDto } from '../dto/create-sync-product.dto';
import { SyncReferenceService } from './sync-reference.service';
import { type SyncCaller, SyncWriteExecutor } from './sync-write-executor';

/** Tạo sản phẩm từ máy shop — luôn là NHÁP, nhân viên duyệt xong mới lên web. */
@Injectable()
export class SyncProductCreateService {
    constructor(
        private readonly executor: SyncWriteExecutor,
        private readonly repository: SyncWriteRepository,
        private readonly referenceService: SyncReferenceService,
        private readonly productsService: ProductsService,
        private readonly skuSuggestionService: SkuSuggestionService,
        private readonly brandsService: BrandsService,
        private readonly uploadsService: UploadsService,
    ) {}

    create(
        dto: CreateSyncProductDto,
        files: Express.Multer.File[],
        caller: SyncCaller,
    ): Promise<CreatedSyncProductDto> {
        const payload = {
            dto,
            files: files.map(({ buffer }) => createHash('sha256').update(buffer).digest('hex')),
        };
        let images: string[] | undefined;

        return this.executor.execute(caller, payload, async () => {
            await this.assertCodesFree(dto);
            if (dto.brandId) await this.brandsService.findOne(dto.brandId);
            const attributeValueIds = dto.attributeValueIds ?? [];
            const missing = findMissingAttributes(
                await this.referenceService.listAttributes(dto.categoryId),
                attributeValueIds,
            );
            const sku =
                dto.sku ??
                (await this.skuSuggestionService.suggest(dto.categoryId, dto.brandId)).sku;

            // Tải ảnh sau cùng để dữ liệu sai không để lại ảnh thừa, và chỉ tải một lần
            images ??= await this.uploadImages(files);
            const draft = await this.buildDraft(dto, sku, images);
            const response = {
                sku,
                status: ProductStatus.DRAFT as const,
                quantity: draft.variant.stock,
                images,
                missingAttributes: missing.map(({ id, name }) => ({ id, name })),
            };
            return async (uow) => ({ ...(await uow.insertDraftProduct(draft)), ...response });
        });
    }

    private async assertCodesFree({ sku, barcode }: CreateSyncProductDto): Promise<void> {
        const [owner] = await this.repository.findCodeOwners(sku, barcode);
        if (!owner) return;
        const code = owner.sku === sku ? `SKU ${sku}` : `Mã vạch ${barcode}`;
        throw new ConflictException(
            owner.isProductDeleted
                ? `${code} thuộc một sản phẩm đã xoá trên web — nhờ nhân viên xử lý`
                : `${code} đã có trên web (SKU ${owner.sku}) — tra /sync/products/lookup rồi nhập kho`,
        );
    }

    private async uploadImages(files: Express.Multer.File[]): Promise<string[]> {
        if (files.length === 0) return [];
        const uploaded = await this.uploadsService.uploadImages(files, UploadFolder.PRODUCTS);
        return uploaded.map(({ url }) => url);
    }

    private async buildDraft(
        dto: CreateSyncProductDto,
        sku: string,
        images: string[],
    ): Promise<NewSyncProduct> {
        const [thumbnail, ...gallery] = images;
        return {
            product: {
                name: dto.name,
                // Tên toàn kana / kanji không ra slug nào -> lấy SKU
                slug: await this.productsService.resolveSlug(slugify(dto.name) || sku),
                condition: dto.condition,
                shortDescription: dto.shortDescription ?? null,
                thumbnail: thumbnail ?? null,
                images: gallery.length > 0 ? gallery : null,
                specifications:
                    dto.specifications?.map(({ name, value }, position) => ({
                        name,
                        value,
                        position,
                    })) ?? null,
                categoryId: dto.categoryId,
                brandId: dto.brandId ?? null,
            },
            variant: {
                sku,
                barcode: dto.barcode ?? null,
                price: dto.price,
                stock: dto.quantity ?? 0,
            },
            descriptionHtml: dto.description ? toDescriptionHtml(dto.description) : null,
            attributeValueIds: dto.attributeValueIds ?? [],
        };
    }
}
