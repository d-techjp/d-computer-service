import { routeLabel, UNMATCHED_ROUTE } from './route-label';

describe('routeLabel', () => {
    it('dùng route template, không dùng URL thật có id', () => {
        expect(routeLabel({ baseUrl: '', route: { path: '/api/v1/orders/:id' } })).toBe(
            '/api/v1/orders/:id',
        );
    });

    it('nối baseUrl khi route nằm trong router con', () => {
        expect(routeLabel({ baseUrl: '/api', route: { path: '/v1/products' } })).toBe(
            '/api/v1/products',
        );
    });

    it('gom request không khớp route (404, bot dò đường) vào một nhãn', () => {
        expect(routeLabel({})).toBe(UNMATCHED_ROUTE);
        expect(routeLabel({ route: { path: /regex/ } })).toBe(UNMATCHED_ROUTE);
        // handler 404 của Nest dưới global prefix
        expect(routeLabel({ baseUrl: '', route: { path: '/api{/*splat}' } })).toBe(UNMATCHED_ROUTE);
    });

    it('route gốc rỗng thành "/"', () => {
        expect(routeLabel({ baseUrl: '', route: { path: '' } })).toBe('/');
    });
});
