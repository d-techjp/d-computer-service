import { OrderSource } from '../../orders/enums/order.enum';
import type { DashboardRepository } from '../domain/dashboard.repository';
import { DashboardService } from './dashboard.service';

function makeRepository(overrides: Partial<DashboardRepository> = {}): DashboardRepository {
    return {
        revenueTotals: jest.fn().mockResolvedValue({ orderCount: 0, revenue: 0 }),
        dailyRevenue: jest.fn().mockResolvedValue([]),
        statusBreakdown: jest.fn().mockResolvedValue([]),
        topProducts: jest.fn().mockResolvedValue([]),
        staffSales: jest.fn().mockResolvedValue([]),
        sourceBreakdown: jest.fn().mockResolvedValue([]),
        newCustomerCount: jest.fn().mockResolvedValue(0),
        lowStockCount: jest.fn().mockResolvedValue(0),
        ...overrides,
    };
}

const RANGE = { from: '2026-12-01T00:00:00.000Z', to: '2026-12-10T23:59:59.999Z' };

describe('DashboardService.sourceBreakdown', () => {
    it('trả đủ mọi nguồn theo thứ tự enum, nguồn không có đơn = 0', async () => {
        const service = new DashboardService(
            makeRepository({
                sourceBreakdown: jest.fn().mockResolvedValue([
                    { source: OrderSource.TIKTOK, orderCount: 3, revenue: 45000.004 },
                    { source: OrderSource.WEBSITE, orderCount: 10, revenue: 120000 },
                ]),
            }),
        );

        const { sourceBreakdown } = await service.getOverview(RANGE);

        expect(sourceBreakdown).toEqual([
            { source: OrderSource.WEBSITE, orderCount: 10, revenue: 120000 },
            { source: OrderSource.STORE, orderCount: 0, revenue: 0 },
            { source: OrderSource.FACEBOOK, orderCount: 0, revenue: 0 },
            { source: OrderSource.TIKTOK, orderCount: 3, revenue: 45000 },
            { source: OrderSource.OTHER, orderCount: 0, revenue: 0 },
        ]);
    });
});
