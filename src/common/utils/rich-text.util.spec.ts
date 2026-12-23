import { sanitizeRichText } from './rich-text.util';

describe('sanitizeRichText', () => {
    it('giữ nguyên HTML mà editor sinh ra', () => {
        const html =
            '<h2>仕様</h2><p style="text-align:center"><strong>Core i5</strong> / <em>16GB</em></p>' +
            '<ul><li>SSD 500GB</li></ul><hr /><p>行1<br />行2</p>' +
            '<img src="https://cdn.d-techjp.com/products/a.webp" alt="PC" width="800" height="600" />' +
            '<a href="https://d-techjp.com/products" target="_blank" rel="noopener noreferrer nofollow">一覧</a>';

        expect(sanitizeRichText(html)).toBe(html);
    });

    it.each([
        ['<p>ok</p><script>alert(1)</script>', '<p>ok</p>'],
        ['<img src="x" onerror="alert(1)" />', '<img src="x" />'],
        ['<a href="javascript:alert(1)">x</a>', '<a>x</a>'],
        ['<p onclick="steal()">x</p>', '<p>x</p>'],
        ['<iframe src="https://evil.example"></iframe><p>x</p>', '<p>x</p>'],
        ['<p style="position:fixed;background:url(//evil)">x</p>', '<p>x</p>'],
        ['<img src="data:image/svg+xml;base64,AAAA" />', '<img />'],
        ['<svg><script>alert(1)</script></svg>', ''],
    ])('gỡ phần nguy hiểm: %s', (dirty, clean) => {
        expect(sanitizeRichText(dirty)).toBe(clean);
    });

    it('thẻ không có trong danh sách thì bỏ thẻ, giữ chữ', () => {
        expect(sanitizeRichText('<div><font color="red">セール</font></div>')).toBe('セール');
    });

    it('link mở tab mới luôn có noopener', () => {
        expect(sanitizeRichText('<a href="https://example.com" target="_blank">x</a>')).toBe(
            '<a href="https://example.com" target="_blank" rel="noopener noreferrer nofollow">x</a>',
        );
    });
});
