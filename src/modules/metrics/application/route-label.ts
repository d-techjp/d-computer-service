/** Request không khớp route nào (404, bot dò đường dẫn): gom chung một nhãn. */
export const UNMATCHED_ROUTE = 'unmatched';

interface RoutedRequest {
    baseUrl?: string;
    route?: { path?: unknown };
}

/**
 * Nhãn `route` cho metric HTTP: route template mà Express đã khớp (`/api/v1/orders/:id`),
 * không bao giờ là URL thật — URL thật chứa id nên mỗi đơn sẽ thành một series riêng.
 *
 * Route wildcard (`/api{/*splat}`) là handler 404 của Nest dưới global prefix, không phải
 * endpoint thật — gộp vào `unmatched` cùng các 404 khác.
 */
export function routeLabel(req: RoutedRequest): string {
    const path = req.route?.path;
    if (typeof path !== 'string' || path.includes('*')) return UNMATCHED_ROUTE;
    return `${req.baseUrl ?? ''}${path}` || '/';
}
