import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import { ADMIN_ROUTE_PREFIX } from './common/decorators/admin-controller.decorator';
import { API_KEY_SECURITY } from './modules/api-keys/decorators/api-key-auth.decorator';
import { API_KEY_HEADER } from './modules/api-keys/guards/api-key.guard';

/** Nhóm API đọc tài liệu: storefront, trang quản trị, hay phần mềm ở shop (bên ngoài). */
export const API_AUDIENCES = ['client', 'admin', 'sync'] as const;
export type ApiAudience = (typeof API_AUDIENCES)[number];

const AUDIENCE_LABEL: Record<ApiAudience, string> = {
    client: 'Client',
    admin: 'Admin',
    sync: 'Đồng bộ sổ bán hàng',
};

const audienceOf = (path: string): ApiAudience => {
    if (path.includes(`/${ADMIN_ROUTE_PREFIX}/`)) return 'admin';
    return path.includes('/sync/') ? 'sync' : 'client';
};

const SCHEMA_REF_PATTERN = /"#\/components\/schemas\/([^"]+)"/g;

/** Tên mọi schema mà `node` tham chiếu tới, lần theo cả `$ref` lồng nhau. */
const collectSchemaNames = (
    node: unknown,
    schemas: Record<string, unknown>,
    found = new Set<string>(),
): Set<string> => {
    for (const [, name] of JSON.stringify(node).matchAll(SCHEMA_REF_PATTERN)) {
        if (found.has(name)) continue;
        found.add(name);
        collectSchemaNames(schemas[name] ?? {}, schemas, found);
    }
    return found;
};

/**
 * Tài liệu sync giao cho bên NGOÀI nên phải cắt sạch: để nguyên `components` là lộ
 * toàn bộ DTO quản trị (giá vốn, phân quyền…) trong file đưa khách.
 */
const toExternalDocument = (document: OpenAPIObject): OpenAPIObject => {
    const schemas = document.components?.schemas ?? {};
    const used = collectSchemaNames(document.paths, schemas);
    const scheme = document.components?.securitySchemes?.[API_KEY_SECURITY];
    return {
        ...document,
        info: {
            ...document.info,
            title: 'D-Tech Sync API',
            description:
                'API để phần mềm ở shop lấy đơn hàng, sản phẩm, tồn kho; tạo sản phẩm nháp và ' +
                'nhập / xuất kho (cần key có quyền ghi). ' +
                `Gửi khoá ở header \`${API_KEY_HEADER}\`, tối đa 60 request/phút. ` +
                'Dữ liệu mới xuất hiện ở các feed sau khoảng 30 giây.',
        },
        components: {
            schemas: Object.fromEntries(Object.entries(schemas).filter(([name]) => used.has(name))),
            ...(scheme ? { securitySchemes: { [API_KEY_SECURITY]: scheme } } : {}),
        },
    };
};

/**
 * Nguồn sự thật duy nhất cho tài liệu OpenAPI — dùng chung bởi `main.ts` (mount Swagger UI)
 * và `scripts/export-openapi.ts` (xuất file phục vụ Postman / công cụ khác).
 *
 * Trả về document ĐẦY ĐỦ (client + admin + sync). Dùng `pickAudience()` để cắt theo từng phía.
 */
export const createOpenApiDocument = (app: INestApplication): OpenAPIObject => {
    const config = new DocumentBuilder()
        .setTitle('D-Computer Service API')
        .setDescription('API thương mại điện tử: auth, users, products, orders, articles...')
        .setVersion('1.0')
        // Không truyền tên thứ 2 -> mặc định 'bearer', khớp với @ApiBearerAuth() không tham số
        // dùng ở mọi controller. Đặt tên khác đi sẽ khiến nút Authorize không tự gắn được token.
        .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' })
        .addApiKey({ type: 'apiKey', in: 'header', name: API_KEY_HEADER }, API_KEY_SECURITY)
        // Path đã gồm sẵn global prefix + version (/api/v1/...) nên server chỉ cần domain gốc.
        // openapi-to-postmanv2 dùng URL này để suy ra biến {{baseUrl}} cho Postman collection.
        .addServer('http://localhost:3000', 'Local')
        .build();

    return SwaggerModule.createDocument(app, config);
};

/**
 * Cắt document đầy đủ thành tài liệu của riêng một phía, dựa trên tiền tố `admin/`
 * hoặc `sync/` trong path. Lọc ở mức path (không dùng option `include` của SwaggerModule) vì
 * controller client và admin của cùng một tài nguyên nằm chung một Nest module.
 *
 * Với client/admin, `components` giữ nguyên: schema thừa không hiển thị trên UI, mà lọc chúng thì
 * phải lần theo `$ref` lồng nhau — không đáng.
 */
export const pickAudience = (document: OpenAPIObject, audience: ApiAudience): OpenAPIObject => {
    // Không còn route nào dùng chung: phía quản trị có bản `/admin/auth/*` riêng,
    // nên cắt gọn theo tiền tố là đủ và mỗi tài liệu chỉ chứa đúng phần của mình.
    const scoped: OpenAPIObject = {
        ...document,
        info: {
            ...document.info,
            title: `${document.info.title} — ${AUDIENCE_LABEL[audience]}`,
        },
        paths: Object.fromEntries(
            Object.entries(document.paths).filter(([path]) => audienceOf(path) === audience),
        ),
    };
    return audience === 'sync' ? toExternalDocument(scoped) : scoped;
};
