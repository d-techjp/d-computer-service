import { computePcBuildTotals, includedTaxOf, lineTotal } from './pc-build-pricing';

describe('pc-build-pricing', () => {
    it('cộng linh kiện theo số lượng rồi cộng phí lắp ráp', () => {
        const totals = computePcBuildTotals(
            [
                { unitPrice: 20000, quantity: 1 },
                { unitPrice: 6000, quantity: 2 },
                { unitPrice: 8500, quantity: 1 },
            ],
            5000,
        );
        expect(totals).toEqual({
            partsTotal: 40500,
            assemblyFee: 5000,
            total: 45500,
            includedTax: 4136,
        });
    });

    it('khớp đúng số của mẫu 請求書 (135,500 yên)', () => {
        const prices = [20000, 3000, 22000, 12000, 17000, 40000, 8000, 8500];
        const totals = computePcBuildTotals(
            prices.map((unitPrice) => ({ unitPrice, quantity: 1 })),
            5000,
        );
        expect(totals.total).toBe(135500);
    });

    it('cấu hình rỗng, không phí → 0', () => {
        expect(computePcBuildTotals([], 0)).toEqual({
            partsTotal: 0,
            assemblyFee: 0,
            total: 0,
            includedTax: 0,
        });
    });

    it('phí âm bị chặn về 0, số lẻ làm tròn về yên nguyên', () => {
        expect(computePcBuildTotals([], -500).assemblyFee).toBe(0);
        expect(computePcBuildTotals([], 1000.4).assemblyFee).toBe(1000);
        expect(lineTotal({ unitPrice: 1999.5, quantity: 2 })).toBe(4000);
    });

    it('thuế trong giá làm tròn xuống', () => {
        expect(includedTaxOf(1100)).toBe(100);
        expect(includedTaxOf(1099)).toBe(99);
        expect(includedTaxOf(135500)).toBe(12318);
    });
});
