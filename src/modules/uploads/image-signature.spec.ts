import { detectImageType } from './image-signature';

const bytes = (...values: number[]) => Buffer.from(values);

describe('detectImageType', () => {
    it.each([
        ['image/jpeg', bytes(0xff, 0xd8, 0xff, 0xe0, 0x00)],
        ['image/png', bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00)],
        ['image/gif', Buffer.from('GIF89a....')],
        [
            'image/webp',
            Buffer.concat([Buffer.from('RIFF'), bytes(1, 2, 3, 4), Buffer.from('WEBPVP8 ')]),
        ],
    ])('nhận ra %s', (expected, buffer) => {
        expect(detectImageType(buffer)).toBe(expected);
    });

    it.each([
        ['HTML khai là ảnh', Buffer.from('<html><script>alert(1)</script></html>')],
        ['SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>')],
        [
            'RIFF nhưng không phải WebP (file .wav)',
            Buffer.concat([Buffer.from('RIFF'), bytes(1, 2, 3, 4), Buffer.from('WAVE')]),
        ],
        ['file rỗng', Buffer.alloc(0)],
    ])('từ chối %s', (_label, buffer) => {
        expect(detectImageType(buffer)).toBeNull();
    });
});
