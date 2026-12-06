import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Thuộc tính lọc kiểu "refinement" (SFCC) cho màn chọn linh kiện Build PC, kèm
 * `products.warranty_months`.
 *
 * DDL lấy từ `migration:generate` (giữ nguyên tên PK/FK TypeORM sinh để lần
 * generate sau không báo lệch), đã bỏ các lệnh DROP/ADD FK không liên quan.
 *
 * Dữ liệu mặc định: bộ thuộc tính cho 9 nhóm linh kiện, gắn làm bộ lọc theo
 * `categories.sku_code`. Thuộc tính dùng chung (Socket, Loại RAM, Kích thước bo
 * mạch) chỉ có một bản — để sau này lọc tương thích chỉ cần so value id.
 * Danh mục nào chưa có (mã chưa tồn tại) thì bỏ qua, admin gắn tay sau.
 */
interface AttributeSeed {
    code: string;
    name: string;
    allowMultiple: boolean;
    values: string[];
}

const ATTRIBUTES: AttributeSeed[] = [
    {
        code: 'cpu_series',
        name: 'Dòng CPU',
        allowMultiple: false,
        values: [
            'Intel Core Ultra 9',
            'Intel Core Ultra 7',
            'Intel Core Ultra 5',
            'Intel Core i9',
            'Intel Core i7',
            'Intel Core i5',
            'Intel Core i3',
            'AMD Ryzen 9',
            'AMD Ryzen 7',
            'AMD Ryzen 5',
            'AMD Ryzen 3',
        ],
    },
    {
        code: 'cpu_generation',
        name: 'Thế hệ CPU',
        allowMultiple: false,
        values: [
            'Intel Core Ultra 200S (Arrow Lake)',
            'Intel Gen 14 (Raptor Lake Refresh)',
            'Intel Gen 13 (Raptor Lake)',
            'Intel Gen 12 (Alder Lake)',
            'Intel Gen 10–11',
            'AMD Ryzen 9000',
            'AMD Ryzen 8000',
            'AMD Ryzen 7000',
            'AMD Ryzen 5000',
        ],
    },
    {
        code: 'socket',
        name: 'Socket',
        allowMultiple: true, // tản nhiệt hỗ trợ nhiều socket
        values: ['LGA 1851', 'LGA 1700', 'LGA 1200', 'AM5', 'AM4'],
    },
    {
        code: 'chipset',
        name: 'Chipset',
        allowMultiple: false,
        values: [
            'Z890',
            'B860',
            'H810',
            'Z790',
            'B760',
            'H610',
            'X870E',
            'X870',
            'B850',
            'B650',
            'A620',
            'X570',
            'B550',
            'A520',
        ],
    },
    {
        code: 'form_factor',
        name: 'Kích thước bo mạch',
        allowMultiple: true, // case hỗ trợ nhiều chuẩn
        values: ['E-ATX', 'ATX', 'Micro-ATX', 'Mini-ITX'],
    },
    { code: 'ram_type', name: 'Loại RAM', allowMultiple: true, values: ['DDR5', 'DDR4'] },
    {
        code: 'ram_capacity',
        name: 'Dung lượng RAM',
        allowMultiple: false,
        values: ['8GB', '16GB', '32GB', '48GB', '64GB'],
    },
    {
        code: 'ram_bus',
        name: 'Bus RAM',
        allowMultiple: false,
        values: ['3200MHz', '3600MHz', '4800MHz', '5600MHz', '6000MHz', '6400MHz'],
    },
    {
        code: 'gpu_series',
        name: 'Dòng GPU',
        allowMultiple: false,
        values: [
            'NVIDIA GeForce RTX 50',
            'NVIDIA GeForce RTX 40',
            'NVIDIA GeForce RTX 30',
            'AMD Radeon RX 9000',
            'AMD Radeon RX 7000',
            'Intel Arc',
        ],
    },
    {
        code: 'vram',
        name: 'Dung lượng VRAM',
        allowMultiple: false,
        values: ['4GB', '6GB', '8GB', '12GB', '16GB', '20GB', '24GB', '32GB'],
    },
    {
        code: 'storage_type',
        name: 'Loại ổ cứng',
        allowMultiple: false,
        values: ['SSD NVMe PCIe 5.0', 'SSD NVMe PCIe 4.0', 'SSD NVMe PCIe 3.0', 'SSD SATA', 'HDD'],
    },
    {
        code: 'storage_capacity',
        name: 'Dung lượng ổ cứng',
        allowMultiple: false,
        values: ['256GB', '512GB', '1TB', '2TB', '4TB'],
    },
    {
        code: 'psu_wattage',
        name: 'Công suất nguồn',
        allowMultiple: false,
        values: ['550W', '650W', '750W', '850W', '1000W', '1200W'],
    },
    {
        code: 'psu_rating',
        name: 'Chuẩn 80 Plus',
        allowMultiple: false,
        values: ['80 Plus', 'Bronze', 'Gold', 'Platinum', 'Titanium'],
    },
    {
        code: 'cooler_type',
        name: 'Loại tản nhiệt',
        allowMultiple: false,
        values: ['Tản khí', 'Tản nước AIO'],
    },
    {
        code: 'monitor_size',
        name: 'Kích thước màn hình',
        allowMultiple: false,
        values: ['22 inch', '24 inch', '27 inch', '32 inch', '34 inch'],
    },
    {
        code: 'monitor_resolution',
        name: 'Độ phân giải',
        allowMultiple: false,
        values: ['Full HD', '2K QHD', '4K UHD', 'UltraWide'],
    },
    {
        code: 'monitor_refresh',
        name: 'Tần số quét',
        allowMultiple: false,
        values: ['60Hz', '75Hz', '100Hz', '144Hz', '165Hz', '180Hz', '240Hz', '360Hz'],
    },
];

/** Mã danh mục → thuộc tính làm bộ lọc, theo thứ tự hiển thị */
const REFINEMENTS: Record<string, string[]> = {
    CPU: ['cpu_series', 'socket', 'cpu_generation'],
    MB: ['socket', 'chipset', 'form_factor', 'ram_type'],
    RAM: ['ram_type', 'ram_capacity', 'ram_bus'],
    VGA: ['gpu_series', 'vram'],
    STOR: ['storage_type', 'storage_capacity'],
    PSU: ['psu_wattage', 'psu_rating'],
    COOL: ['cooler_type', 'socket'],
    CASE: ['form_factor'],
    MON: ['monitor_size', 'monitor_resolution', 'monitor_refresh'],
};

export class CreateProductAttributes1788600000000 implements MigrationInterface {
    name = 'CreateProductAttributes1788600000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await this.createSchema(queryRunner);
        await this.seedAttributes(queryRunner);
        await this.seedRefinements(queryRunner);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "products" DROP COLUMN "warranty_months"`);
        // DROP TABLE kéo theo index + FK của chính bảng đó
        await queryRunner.query(`DROP TABLE "product_attribute_assignments"`);
        await queryRunner.query(`DROP TABLE "category_refinements"`);
        await queryRunner.query(`DROP TABLE "attribute_values"`);
        await queryRunner.query(`DROP TABLE "attributes"`);
    }

    private async createSchema(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "products" ADD "warranty_months" integer`);

        await queryRunner.query(
            `CREATE TABLE "attributes" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "code" character varying(50) NOT NULL, "name" character varying(100) NOT NULL, "allow_multiple" boolean NOT NULL DEFAULT false, "position" integer NOT NULL DEFAULT '0', CONSTRAINT "PK_32216e2e61830211d3a5d7fa72c" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "uq_attributes_code" ON "attributes" ("code")`,
        );

        await queryRunner.query(
            `CREATE TABLE "attribute_values" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "attribute_id" uuid NOT NULL, "value" character varying(100) NOT NULL, "position" integer NOT NULL DEFAULT '0', CONSTRAINT "PK_3babf93d1842d73e7ba849c0160" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "uq_attribute_values_attribute_value" ON "attribute_values" ("attribute_id", "value")`,
        );

        await queryRunner.query(
            `CREATE TABLE "category_refinements" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "category_id" uuid NOT NULL, "attribute_id" uuid NOT NULL, "position" integer NOT NULL DEFAULT '0', CONSTRAINT "PK_023d504388a46ce7d37fe412502" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "uq_category_refinements_category_attribute" ON "category_refinements" ("category_id", "attribute_id")`,
        );

        await queryRunner.query(
            `CREATE TABLE "product_attribute_assignments" ("product_id" uuid NOT NULL, "attribute_value_id" uuid NOT NULL, CONSTRAINT "PK_72615f6a9c288fa98017ad9e7f9" PRIMARY KEY ("product_id", "attribute_value_id"))`,
        );
        // Đếm số sản phẩm theo giá trị (bộ lọc) đi từ phía value -> cần index riêng
        await queryRunner.query(
            `CREATE INDEX "idx_product_attribute_assignments_value" ON "product_attribute_assignments" ("attribute_value_id")`,
        );

        await queryRunner.query(
            `ALTER TABLE "attribute_values" ADD CONSTRAINT "FK_be02d0f6a15bc7a0d835f832b62" FOREIGN KEY ("attribute_id") REFERENCES "attributes"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
        );
        await queryRunner.query(
            `ALTER TABLE "category_refinements" ADD CONSTRAINT "FK_113d6b514c560325d3af78358b4" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
        );
        await queryRunner.query(
            `ALTER TABLE "category_refinements" ADD CONSTRAINT "FK_c4a1ba8f661ed8e488144d8eddf" FOREIGN KEY ("attribute_id") REFERENCES "attributes"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
        );
        await queryRunner.query(
            `ALTER TABLE "product_attribute_assignments" ADD CONSTRAINT "FK_4696f93ead57b0e9278483c775f" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
        );
        await queryRunner.query(
            `ALTER TABLE "product_attribute_assignments" ADD CONSTRAINT "FK_19f4401bb24f8830e59532bd193" FOREIGN KEY ("attribute_value_id") REFERENCES "attribute_values"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
        );
    }

    private async seedAttributes(queryRunner: QueryRunner): Promise<void> {
        for (const [position, seed] of ATTRIBUTES.entries()) {
            const [{ id }] = (await queryRunner.query(
                `INSERT INTO "attributes" ("code", "name", "allow_multiple", "position")
                 VALUES ($1, $2, $3, $4) RETURNING "id"`,
                [seed.code, seed.name, seed.allowMultiple, position],
            )) as { id: string }[];
            await queryRunner.query(
                `INSERT INTO "attribute_values" ("attribute_id", "value", "position")
                 SELECT $1, v.value, v.ord - 1
                 FROM unnest($2::text[]) WITH ORDINALITY AS v(value, ord)`,
                [id, seed.values],
            );
        }
    }

    private async seedRefinements(queryRunner: QueryRunner): Promise<void> {
        for (const [categoryCode, attributeCodes] of Object.entries(REFINEMENTS)) {
            await queryRunner.query(
                `INSERT INTO "category_refinements" ("category_id", "attribute_id", "position")
                 SELECT c.id, a.id, x.ord - 1
                 FROM unnest($2::text[]) WITH ORDINALITY AS x(code, ord)
                 JOIN "attributes" a ON a.code = x.code
                 JOIN "categories" c ON c.sku_code = $1 AND c.deleted_at IS NULL`,
                [categoryCode, attributeCodes],
            );
        }
    }
}
