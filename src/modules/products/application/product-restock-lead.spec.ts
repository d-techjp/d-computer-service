import { assertRestockLeadRange } from './product-restock-lead';

describe('assertRestockLeadRange', () => {
    it('chấp nhận khoảng hợp lệ, một đầu, hoặc không khai', () => {
        expect(() =>
            assertRestockLeadRange({ restockLeadMinMonths: 1, restockLeadMaxMonths: 3 }),
        ).not.toThrow();
        expect(() =>
            assertRestockLeadRange({ restockLeadMinMonths: 2, restockLeadMaxMonths: 2 }),
        ).not.toThrow();
        expect(() => assertRestockLeadRange({ restockLeadMaxMonths: 3 })).not.toThrow();
        expect(() => assertRestockLeadRange({})).not.toThrow();
    });

    it('từ chối khi "từ" lớn hơn "đến"', () => {
        expect(() =>
            assertRestockLeadRange({ restockLeadMinMonths: 4, restockLeadMaxMonths: 3 }),
        ).toThrow('Thời gian dự kiến có hàng');
    });

    it('update một đầu thì so với đầu còn lại đang lưu', () => {
        const stored = { restockLeadMinMonths: 2, restockLeadMaxMonths: 6 };
        expect(() => assertRestockLeadRange({ restockLeadMinMonths: 7 }, stored)).toThrow();
        expect(() => assertRestockLeadRange({ restockLeadMaxMonths: 1 }, stored)).toThrow();
        expect(() => assertRestockLeadRange({ restockLeadMinMonths: 5 }, stored)).not.toThrow();
    });

    it('gửi null để xoá một đầu thì không còn gì để so', () => {
        const stored = { restockLeadMinMonths: 2, restockLeadMaxMonths: 6 };
        expect(() =>
            assertRestockLeadRange({ restockLeadMinMonths: 9, restockLeadMaxMonths: null }, stored),
        ).not.toThrow();
    });
});
