/**
 * Mỗi feed là một câu SELECT có cột `id` và `changed_at`; `pageSql` bọc ngoài để
 * lọc và phân trang giống hệt nhau cho cả ba.
 */

export const ORDERS_FEED_SQL = `
    SELECT "o"."id", GREATEST("o"."updated_at", "o"."deleted_at") AS "changed_at"
    FROM "orders" "o"
`;

/** Đổi tên / trạng thái ở sản phẩm cha cũng phải đẩy lại mọi biến thể của nó. */
export const PRODUCTS_FEED_SQL = `
    SELECT
        "v"."id",
        "v"."product_id",
        "v"."sku",
        "p"."name" AS "product_name",
        "v"."name" AS "variant_name",
        "v"."price",
        "p"."is_price_on_request",
        "p"."status" AS "product_status",
        "v"."is_active",
        ("v"."deleted_at" IS NOT NULL OR "p"."deleted_at" IS NOT NULL) AS "is_deleted",
        GREATEST("v"."updated_at", "v"."deleted_at", "p"."updated_at", "p"."deleted_at")
            AS "changed_at"
    FROM "product_variants" "v"
    INNER JOIN "products" "p" ON "p"."id" = "v"."product_id"
`;

/**
 * Dòng đơn `i` (của đơn `o`) đang giữ hàng ở shop. Dòng cha của combo đã bung thành
 * phần bị loại: kho chỉ trừ ở các dòng con. `$1` = danh sách trạng thái giữ hàng.
 */
const HOLDS_STOCK_SQL = `
    CAST("o"."status" AS text) = ANY($1)
    AND "o"."deleted_at" IS NULL
    AND NOT EXISTS (SELECT 1 FROM "order_items" "c" WHERE "c"."parent_item_id" = "i"."id")
`;

/** Số đang giữ của một biến thể (`$2`), cùng cách tính với feed tồn kho. */
export const RESERVED_QUANTITY_SQL = `
    SELECT COALESCE(SUM("i"."quantity"), 0) AS "reserved"
    FROM "order_items" "i"
    INNER JOIN "orders" "o" ON "o"."id" = "i"."order_id"
    WHERE "i"."variant_id" = $2 AND ${HOLDS_STOCK_SQL}
`;

/**
 * Số đang giữ đổi khi ĐƠN đổi trạng thái (processing -> shipping) dù biến thể không
 * đổi gì, nên mốc thay đổi phải tính cả lần cập nhật gần nhất của đơn chứa nó.
 *
 * `$1` = danh sách trạng thái đơn đang giữ hàng.
 */
export const INVENTORY_FEED_SQL = `
    SELECT
        "v"."id",
        "v"."product_id",
        "v"."sku",
        "v"."stock",
        "v"."track_inventory",
        "v"."bundle_inventory_policy",
        "p"."is_price_on_request",
        COALESCE("r"."reserved", 0) AS "reserved",
        ("v"."deleted_at" IS NOT NULL OR "p"."deleted_at" IS NOT NULL) AS "is_deleted",
        GREATEST(
            "v"."updated_at", "v"."deleted_at",
            "p"."updated_at", "p"."deleted_at",
            "r"."last_order_at"
        ) AS "changed_at"
    FROM "product_variants" "v"
    INNER JOIN "products" "p" ON "p"."id" = "v"."product_id"
    LEFT JOIN (
        SELECT
            "i"."variant_id",
            MAX(GREATEST("o"."updated_at", "o"."deleted_at")) AS "last_order_at",
            SUM("i"."quantity") FILTER (
                WHERE ${HOLDS_STOCK_SQL}
            ) AS "reserved"
        FROM "order_items" "i"
        INNER JOIN "orders" "o" ON "o"."id" = "i"."order_id"
        WHERE "i"."variant_id" IS NOT NULL
        GROUP BY "i"."variant_id"
    ) "r" ON "r"."variant_id" = "v"."id"
`;

/**
 * Chỉ trả bản ghi đã "nguội" 30 giây: `updated_at` là giờ BẮT ĐẦU transaction, nên
 * một transaction chậm có thể commit sau với mốc cũ hơn vị trí máy khách đã đọc
 * qua — không chờ thì bản ghi đó mất luôn khỏi luồng đồng bộ.
 */
const SETTLE_INTERVAL = '30 seconds';

export interface PageConditions {
    after: boolean;
    updatedSince: boolean;
}

export interface FeedSql {
    /** Tham số: điều kiện lọc, rồi LIMIT, OFFSET. */
    rows: string;
    /** Tham số: chỉ điều kiện lọc. */
    count: string;
}

/** `firstParam` = số thứ tự tham số đầu tiên còn trống sau tham số riêng của feed. */
export const pageSql = (
    feedSql: string,
    firstParam: number,
    { after, updatedSince }: PageConditions,
): FeedSql => {
    let param = firstParam;
    const conditions = [`"feed"."changed_at" <= now() - INTERVAL '${SETTLE_INTERVAL}'`];
    if (after) {
        conditions.push(
            `("feed"."changed_at", "feed"."id") > ` +
                `(CAST($${param++} AS timestamptz), CAST($${param++} AS uuid))`,
        );
    } else if (updatedSince) {
        conditions.push(`"feed"."changed_at" >= CAST($${param++} AS timestamptz)`);
    }
    const source = `FROM (${feedSql}) "feed" WHERE ${conditions.join(' AND ')}`;

    return {
        rows: `
            SELECT "feed".*, CAST("feed"."changed_at" AS text) AS "position"
            ${source}
            ORDER BY "feed"."changed_at" ASC, "feed"."id" ASC
            LIMIT $${param} OFFSET $${param + 1}
        `,
        count: `SELECT COUNT(*) AS "total" ${source}`,
    };
};
