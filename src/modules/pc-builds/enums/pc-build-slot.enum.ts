/** Nhóm linh kiện trong một cấu hình Build PC — cố định 9 nhóm theo quy trình tại quầy. */
export enum PcBuildSlot {
    CPU = 'cpu',
    MAINBOARD = 'mainboard',
    RAM = 'ram',
    GPU = 'gpu',
    STORAGE = 'storage',
    PSU = 'psu',
    COOLER = 'cooler',
    CASE = 'case',
    MONITOR = 'monitor',
}

export interface PcBuildSlotDefinition {
    slot: PcBuildSlot;
    /** Nhãn tiếng Việt cho admin, cũng là tiền tố tên dòng trên 請求書 ("CPU / i5 12400F") */
    label: string;
    /**
     * Nối nhóm với danh mục qua `categories.sku_code` chứ không qua id/tên: mã là
     * thứ ổn định nhất (đã dùng làm tiền tố SKU), tên danh mục thì admin hay sửa.
     */
    categoryCode: string;
}

/** Thứ tự ở đây là thứ tự hiển thị trên màn Build PC và trên bản in. */
export const PC_BUILD_SLOTS: readonly PcBuildSlotDefinition[] = [
    { slot: PcBuildSlot.CPU, label: 'CPU', categoryCode: 'CPU' },
    { slot: PcBuildSlot.MAINBOARD, label: 'Mainboard', categoryCode: 'MB' },
    { slot: PcBuildSlot.RAM, label: 'RAM', categoryCode: 'RAM' },
    { slot: PcBuildSlot.GPU, label: 'Card đồ hoạ', categoryCode: 'VGA' },
    { slot: PcBuildSlot.STORAGE, label: 'Ổ cứng', categoryCode: 'STOR' },
    { slot: PcBuildSlot.PSU, label: 'Nguồn (PSU)', categoryCode: 'PSU' },
    { slot: PcBuildSlot.COOLER, label: 'Tản nhiệt', categoryCode: 'COOL' },
    { slot: PcBuildSlot.CASE, label: 'Vỏ case', categoryCode: 'CASE' },
    { slot: PcBuildSlot.MONITOR, label: 'Màn hình', categoryCode: 'MON' },
];

export const SLOT_ORDER: ReadonlyMap<PcBuildSlot, number> = new Map(
    PC_BUILD_SLOTS.map((definition, index) => [definition.slot, index]),
);

/** Nhóm có mã danh mục `code`, hoặc `undefined` nếu danh mục không thuộc 9 nhóm */
export function slotOfCategoryCode(code: string | null | undefined): PcBuildSlot | undefined {
    if (!code) return undefined;
    return PC_BUILD_SLOTS.find((definition) => definition.categoryCode === code)?.slot;
}
