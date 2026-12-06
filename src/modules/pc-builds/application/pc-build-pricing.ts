/**
 * Tính tiền một cấu hình Build PC. Hàm thuần, không đụng DB, để test được và để
 * service lẫn bản in dùng chung một công thức.
 *
 * Giá đã gồm 10% thuế tiêu dùng (JPY nguyên), nên tổng chỉ là phép cộng; phần
 * thuế "trong đó" tính ngược và làm tròn xuống, cùng quy ước với hoá đơn bán hàng.
 */
export interface PricedLine {
    unitPrice: number;
    quantity: number;
}

export interface PcBuildTotals {
    partsTotal: number;
    assemblyFee: number;
    total: number;
    /** Thuế 10% nằm trong `total` (内消費税), làm tròn xuống */
    includedTax: number;
}

const TAX_RATE_PERCENT = 10;

export function lineTotal(line: PricedLine): number {
    return Math.round(line.unitPrice) * line.quantity;
}

export function includedTaxOf(totalInclusive: number): number {
    return Math.floor((totalInclusive * TAX_RATE_PERCENT) / (100 + TAX_RATE_PERCENT));
}

export function computePcBuildTotals(lines: PricedLine[], assemblyFee: number): PcBuildTotals {
    const partsTotal = lines.reduce((sum, line) => sum + lineTotal(line), 0);
    const fee = Math.max(0, Math.round(assemblyFee));
    const total = partsTotal + fee;
    return { partsTotal, assemblyFee: fee, total, includedTax: includedTaxOf(total) };
}
