import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Mã ngắn cho danh mục / thương hiệu để gợi ý SKU chuẩn `{DANH MỤC}-{HÃNG}-{SỐ}`.
 *
 * Điền sẵn theo slug cho dữ liệu đang có. Slug nào không có trong bảng (prod có
 * thể khác local) thì để NULL — service gợi ý SKU tự suy mã từ slug lúc chạy,
 * admin đặt lại trong form khi cần. Không đụng tới SKU đã cấp.
 */
const CATEGORY_CODES: Record<string, string> = {
    'gaming-pc': 'GPC',
    'new-gaming-pc': 'NGPC',
    'used-gaming-pc': 'UGPC',
    'pc-parts': 'PART',
    'pc-case': 'CASE',
    'cpu-cooler': 'COOL',
    'power-supply': 'PSU',
    storage: 'STOR',
    memory: 'RAM',
    motherboard: 'MB',
    'graphics-card': 'VGA',
    cpu: 'CPU',
    accessories: 'ACC',
    headset: 'HEAD',
    mouse: 'MOU',
    monitor: 'MON',
    laptop: 'NB',
    macbook: 'MAC',
    'gaming-laptop': 'GNB',
    'chuot-may-tinh': 'MSE',
    'ban-phim': 'KB',
};

const BRAND_CODES: Record<string, string> = {
    amd: 'AMD',
    apple: 'APPL',
    asrock: 'ASRO',
    asus: 'ASUS',
    benq: 'BENQ',
    'cooler-master': 'CM',
    corsair: 'CORS',
    cougar: 'COUG',
    crucial: 'CRUC',
    deepcool: 'DEEP',
    gskill: 'GSKI',
    gigabyte: 'GIGA',
    intel: 'INTE',
    kingston: 'KING',
    kioxia: 'KIOX',
    'lian-li': 'LL',
    logitech: 'LOGI',
    msi: 'MSI',
    nvidia: 'NVID',
    palit: 'PALI',
    razer: 'RAZE',
    samsung: 'SAMS',
    sapphire: 'SAPP',
    seasonic: 'SEAS',
    thermaltake: 'THER',
    'western-digital': 'WD',
    zotac: 'ZOTA',
};

export class AddSkuCodes1788200000000 implements MigrationInterface {
    name = 'AddSkuCodes1788200000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        for (const table of ['categories', 'brands']) {
            await queryRunner.query(
                `ALTER TABLE "${table}" ADD COLUMN "sku_code" character varying(5)`,
            );
            await queryRunner.query(
                `CREATE UNIQUE INDEX "uq_${table}_sku_code" ON "${table}" ("sku_code") ` +
                    `WHERE "sku_code" IS NOT NULL AND "deleted_at" IS NULL`,
            );
        }
        await this.fill(queryRunner, 'categories', CATEGORY_CODES);
        await this.fill(queryRunner, 'brands', BRAND_CODES);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        for (const table of ['brands', 'categories']) {
            await queryRunner.query(`DROP INDEX "public"."uq_${table}_sku_code"`);
            await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN "sku_code"`);
        }
    }

    /** Chỉ bản ghi chưa xoá: bản đã xoá không cần mã, và nếu điền sẽ chiếm mã của bản sống trùng slug */
    private async fill(queryRunner: QueryRunner, table: string, codes: Record<string, string>) {
        for (const [slug, code] of Object.entries(codes)) {
            await queryRunner.query(
                `UPDATE "${table}" SET "sku_code" = $1 WHERE "slug" = $2 AND "deleted_at" IS NULL`,
                [code, slug],
            );
        }
    }
}
