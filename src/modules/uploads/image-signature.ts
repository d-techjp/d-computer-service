import type { ALLOWED_IMAGE_MIME_TYPES } from './constants/upload.constants';

type ImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

const startsWith = (buffer: Buffer, bytes: number[], offset = 0): boolean =>
    buffer.length >= offset + bytes.length &&
    bytes.every((byte, index) => buffer[offset + index] === byte);

/**
 * Loại ảnh THẬT, đọc từ mấy byte đầu của file. `null` nếu không phải bốn loại được nhận.
 *
 * `file.mimetype` là do bên gửi khai: đổi header là một file HTML / SVG chứa script
 * lọt qua bộ lọc và nằm trên domain ảnh công khai dưới danh nghĩa `image/png`.
 */
export function detectImageType(buffer: Buffer): ImageMimeType | null {
    if (startsWith(buffer, [0xff, 0xd8, 0xff])) return 'image/jpeg';
    if (startsWith(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
    // "GIF87a" / "GIF89a"
    if (startsWith(buffer, [0x47, 0x49, 0x46, 0x38])) return 'image/gif';
    // "RIFF" <4 byte kích thước> "WEBP"
    if (
        startsWith(buffer, [0x52, 0x49, 0x46, 0x46]) &&
        startsWith(buffer, [0x57, 0x45, 0x42, 0x50], 8)
    ) {
        return 'image/webp';
    }
    return null;
}
