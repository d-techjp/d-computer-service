import type {
    EntityManager,
    EntityTarget,
    FindOptionsRelations,
    FindOptionsWhere,
    ObjectLiteral,
} from 'typeorm';
import { ApiKey } from '../../api-keys/entities/api-key.entity';
import { Article } from '../../articles/entities/article.entity';
import { Brand } from '../../brands/entities/brand.entity';
import { Carousel } from '../../carousels/entities/carousel.entity';
import { Category } from '../../categories/entities/category.entity';
import { NotificationSettings } from '../../notification-settings/entities/notification-settings.entity';
import { Order } from '../../orders/entities/order.entity';
import { Page } from '../../pages/entities/page.entity';
import { PaymentSettings } from '../../payment-settings/entities/payment-settings.entity';
import { PcBuild } from '../../pc-builds/entities/pc-build.entity';
import { AttributeValue } from '../../product-attributes/entities/attribute-value.entity';
import { ProductAttribute } from '../../product-attributes/entities/product-attribute.entity';
import { ProductVariant } from '../../products/entities/product-variant.entity';
import { Product } from '../../products/entities/product.entity';
import { Permission } from '../../rbac/entities/permission.entity';
import { Role } from '../../rbac/entities/role.entity';
import { SiteSettings } from '../../site-settings/entities/site-settings.entity';
import { TiktokVideo } from '../../tiktok-videos/entities/tiktok-video.entity';
import { User } from '../../users/entities/user.entity';
import { normalizeAuditValue, targetKey, type AuditSnapshot, type AuditValue } from './audit-diff';

/**
 * Cách chụp một đối tượng để nhật ký hiện được TÊN của nó và các trường "cũ → mới".
 *
 * Đây là cấu hình, không phải nghiệp vụ: thêm trường cần theo dõi thì thêm vào `values`
 * của đối tượng tương ứng. Chỉ đưa vào những trường người quản lý cần truy vết (giá, tồn
 * kho, trạng thái, quyền…) — nội dung dài (mô tả, bài viết), ảnh và dữ liệu nhạy cảm
 * (`password`, `costPrice`, hash của API key) cố ý KHÔNG có ở đây.
 */
export interface AuditSubject {
    /** `id` null chỉ hợp lệ với đối tượng một-bản-ghi (`singleton`). */
    load(manager: EntityManager, id: string | null): Promise<AuditSnapshot | null>;
    /** Bảng cấu hình chỉ có một dòng: không cần id trên route. */
    singleton?: boolean;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toSnapshot(name: string | null, values: Record<string, unknown> = {}): AuditSnapshot {
    const normalized: Record<string, AuditValue> = {};
    for (const [key, value] of Object.entries(values)) {
        normalized[key] = normalizeAuditValue(value);
    }
    return { name: name ? name.slice(0, 255) : null, values: normalized };
}

function entitySubject<T extends ObjectLiteral>(
    entity: EntityTarget<T>,
    options: {
        relations?: FindOptionsRelations<T>;
        name: (row: T) => string | null | undefined;
        values?: (row: T) => Record<string, unknown>;
        ownerId?: (row: T) => string | undefined;
    },
): AuditSubject {
    return {
        async load(manager, id) {
            if (!id || !UUID_PATTERN.test(id)) return null;
            // `withDeleted`: sau khi xoá mềm vẫn phải đọc được tên để ghi vào log
            const row = await manager.findOne(entity, {
                where: { id } as unknown as FindOptionsWhere<T>,
                relations: options.relations,
                withDeleted: true,
            });
            if (!row) return null;
            return {
                ...toSnapshot(options.name(row) ?? null, options.values?.(row)),
                ownerId: options.ownerId?.(row),
            };
        },
    };
}

function singletonSubject<T extends ObjectLiteral>(
    entity: EntityTarget<T>,
    values: (row: T) => Record<string, unknown>,
): AuditSubject {
    return {
        singleton: true,
        async load(manager) {
            const [row] = await manager.find(entity, { take: 1 });
            return row ? toSnapshot(null, values(row)) : null;
        },
    };
}

function variantValues(variant: ProductVariant): Record<string, unknown> {
    return {
        name: variant.name,
        sku: variant.sku,
        barcode: variant.barcode,
        price: variant.price,
        compareAtPrice: variant.compareAtPrice,
        stock: variant.stock,
        lowStockThreshold: variant.lowStockThreshold,
        isActive: variant.isActive,
        isDefault: variant.isDefault,
        trackInventory: variant.trackInventory,
    };
}

const product = entitySubject(Product, {
    relations: { category: true, brand: true },
    name: (row) => row.name,
    values: (row) => ({
        name: row.name,
        slug: row.slug,
        status: row.status,
        productType: row.productType,
        condition: row.condition,
        isFeatured: row.isFeatured,
        isPriceOnRequest: row.isPriceOnRequest,
        warrantyMonths: row.warrantyMonths,
        restockLeadMinMonths: row.restockLeadMinMonths,
        restockLeadMaxMonths: row.restockLeadMaxMonths,
        category: row.category?.name,
        brand: row.brand?.name,
        shortDescription: row.shortDescription,
    }),
});

const variant = entitySubject(ProductVariant, {
    relations: { product: true },
    name: (row) => (row.product ? `${row.product.name} (${row.sku})` : row.sku),
    values: variantValues,
    ownerId: (row) => row.productId,
});

/**
 * Mọi biến thể của một sản phẩm, cho các route sửa hàng loạt (`PATCH /products/:id/variants`,
 * sinh biến thể từ tuỳ chọn): mỗi trường mang SKU làm `target` để log chỉ ra đúng biến thể
 * nào đổi giá/tồn. Biến thể đã xoá mềm bị bỏ qua nên "xoá" hiện thành giá trị → trống.
 */
const productVariants: AuditSubject = {
    async load(manager, id) {
        if (!id || !UUID_PATTERN.test(id)) return null;
        const owner = await manager.findOne(Product, { where: { id }, withDeleted: true });
        if (!owner) return null;

        const variants = await manager.find(ProductVariant, { where: { productId: id } });
        const values: Record<string, unknown> = {};
        for (const item of variants) {
            for (const [field, value] of Object.entries(variantValues(item))) {
                if (field !== 'sku') values[targetKey(field, item.sku)] = value;
            }
        }
        return toSnapshot(owner.name, values);
    },
};

const order = entitySubject(Order, {
    name: (row) => row.code,
    values: (row) => ({
        status: row.status,
        paymentStatus: row.paymentStatus,
        paymentMethod: row.paymentMethod,
        source: row.source,
        total: row.total,
    }),
});

const user = entitySubject(User, {
    relations: { role: true },
    name: (row) => row.fullName || row.username,
    values: (row) => ({
        fullName: row.fullName,
        username: row.username,
        email: row.email,
        phone: row.phone,
        status: row.status,
        role: row.role?.name,
    }),
});

const role = entitySubject(Role, {
    relations: { permissions: true },
    name: (row) => row.name,
    values: (row) => ({
        name: row.name,
        description: row.description,
        permissions: row.permissions?.map((permission) => permission.code) ?? [],
    }),
});

const category = entitySubject(Category, {
    relations: { parent: true },
    name: (row) => row.name,
    values: (row) => ({
        name: row.name,
        slug: row.slug,
        skuCode: row.skuCode,
        parent: row.parent?.name,
        sortOrder: row.sortOrder,
        isActive: row.isActive,
    }),
});

/** Khoá là `resource` của `@LogActivity` (hoặc `subject` nếu handler chỉ định riêng). */
export const AUDIT_SUBJECTS: Record<string, AuditSubject> = {
    product,
    product_description: product,
    product_option: product,
    product_attributes: product,
    product_variants: productVariants,
    product_variant: variant,
    product_variant_stock: variant,
    product_bundle_item: variant,
    inventory_import: variant,
    inventory_export: variant,
    order,
    order_payment: order,
    order_source: order,
    user,
    user_role: user,
    role,
    role_permissions: role,
    category,
    category_refinements: category,
    permission: entitySubject(Permission, {
        name: (row) => `${row.name} (${row.code})`,
        values: (row) => ({ name: row.name, module: row.module, description: row.description }),
    }),
    brand: entitySubject(Brand, {
        name: (row) => row.name,
        values: (row) => ({
            name: row.name,
            slug: row.slug,
            skuCode: row.skuCode,
            website: row.website,
            country: row.country,
            sortOrder: row.sortOrder,
            isActive: row.isActive,
        }),
    }),
    article: entitySubject(Article, {
        relations: { category: true },
        name: (row) => row.title,
        values: (row) => ({
            title: row.title,
            slug: row.slug,
            status: row.status,
            category: row.category?.name,
            excerpt: row.excerpt,
        }),
    }),
    page: entitySubject(Page, {
        name: (row) => row.title,
        values: (row) => ({ title: row.title, slug: row.slug, status: row.status }),
    }),
    carousel: entitySubject(Carousel, {
        name: (row) => row.name,
        values: (row) => ({
            name: row.name,
            subtitle: row.subtitle,
            filterQuery: row.filterQuery,
            itemLimit: row.itemLimit,
            sortOrder: row.sortOrder,
            isActive: row.isActive,
        }),
    }),
    tiktok_video: entitySubject(TiktokVideo, {
        name: (row) => row.description || row.videoUrl,
        values: (row) => ({
            videoUrl: row.videoUrl,
            description: row.description,
            sortOrder: row.sortOrder,
            isActive: row.isActive,
        }),
    }),
    api_key: entitySubject(ApiKey, {
        name: (row) => `${row.name} (${row.prefix})`,
        values: (row) => ({
            name: row.name,
            scopes: row.scopes,
            expiresAt: row.expiresAt,
            revokedAt: row.revokedAt,
        }),
    }),
    pc_build: entitySubject(PcBuild, {
        name: (row) => `${row.code} · ${row.name}`,
        values: (row) => ({
            name: row.name,
            customerName: row.customerName,
            customerPhone: row.customerPhone,
            assemblyFee: row.assemblyFee,
            partsTotal: row.partsTotal,
            total: row.total,
            note: row.note,
        }),
    }),
    attribute: entitySubject(ProductAttribute, {
        name: (row) => row.name,
        values: (row) => ({ name: row.name, code: row.code, allowMultiple: row.allowMultiple }),
    }),
    attribute_value: entitySubject(AttributeValue, {
        relations: { attribute: true },
        name: (row) => (row.attribute ? `${row.attribute.name}: ${row.value}` : row.value),
        values: (row) => ({ value: row.value, position: row.position }),
    }),
    site_settings: singletonSubject(SiteSettings, (row) => ({
        companyName: row.companyName,
        phone: row.phone,
        hotline: row.hotline,
        address: row.address,
        supportEmail: row.supportEmail,
        invoiceRegistrationNumber: row.invoiceRegistrationNumber,
    })),
    notification_settings: singletonSubject(NotificationSettings, (row) => ({
        orderNotifyEmails: row.orderNotifyEmails,
        contactNotifyEmails: row.contactNotifyEmails,
    })),
    payment_settings: singletonSubject(PaymentSettings, (row) => ({
        codEnabled: row.codEnabled,
        cardEnabled: row.cardEnabled,
        cardInstallmentsEnabled: row.cardInstallmentsEnabled,
        paypayEnabled: row.paypayEnabled,
        alipayEnabled: row.alipayEnabled,
    })),
};
