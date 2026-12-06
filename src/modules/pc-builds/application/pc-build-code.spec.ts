import { buildPcBuildCode } from './pc-build-code';

describe('buildPcBuildCode', () => {
    it('lấy ngày theo giờ Tokyo, không theo UTC', () => {
        // 2026-12-06 16:30 UTC = 2026-12-07 01:30 JST
        expect(buildPcBuildCode(new Date('2026-12-06T16:30:00Z'), 7)).toBe('DC-20261207-0007');
    });

    it('số thứ tự dài hơn 4 chữ số vẫn giữ nguyên', () => {
        expect(buildPcBuildCode(new Date('2026-03-12T03:00:00Z'), 12345)).toBe('DC-20260312-12345');
    });
});
