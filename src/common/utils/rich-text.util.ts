import sanitizeHtml from 'sanitize-html';

/**
 * Lọc HTML từ rich text editor của trang quản trị trước khi lưu.
 *
 * Storefront in thẳng HTML này ra trang (`dangerouslySetInnerHTML`). Không lọc thì một
 * tài khoản nhân viên bị lộ, hoặc một lệnh gọi API thẳng, cài được `<script>` chạy trên
 * trình duyệt của mọi khách xem sản phẩm / bài viết đó.
 *
 * Danh sách cho phép = đúng những gì editor (Tiptap: starter-kit, link, image,
 * text-align) sinh ra. Thứ khác bị bỏ thẻ, giữ lại chữ bên trong.
 */
const OPTIONS: sanitizeHtml.IOptions = {
    allowedTags: [
        'p',
        'br',
        'hr',
        'h1',
        'h2',
        'h3',
        'h4',
        'h5',
        'h6',
        'strong',
        'b',
        'em',
        'i',
        'u',
        's',
        'code',
        'pre',
        'blockquote',
        'ul',
        'ol',
        'li',
        'a',
        'img',
        'span',
    ],
    allowedAttributes: {
        a: ['href', 'target', 'rel', 'title'],
        img: ['src', 'alt', 'title', 'width', 'height'],
        ol: ['start'],
        '*': ['style'],
    },
    // `style` chỉ để căn lề — không cho màu, vị trí, url(...)
    allowedStyles: {
        '*': { 'text-align': [/^(left|right|center|justify)$/] },
    },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    allowedSchemesByTag: { img: ['http', 'https'] },
    allowProtocolRelative: false,
    // Link mở tab mới mà thiếu `noopener` thì trang đích điều khiển được tab gốc
    transformTags: {
        a: (tagName, attribs) => ({
            tagName,
            attribs:
                attribs.target === '_blank'
                    ? { ...attribs, rel: 'noopener noreferrer nofollow' }
                    : attribs,
        }),
    },
};

export function sanitizeRichText(html: string): string {
    return sanitizeHtml(html, OPTIONS);
}
