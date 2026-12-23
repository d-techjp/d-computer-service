/** Field bị che khi lưu body vào metadata của log. */
const SENSITIVE_FIELDS = [
    'password',
    'currentPassword',
    'newPassword',
    'confirmPassword',
    'token',
    'accessToken',
    'refreshToken',
    'secret',
    'authorization',
];

const MAX_METADATA_LENGTH = 4000;

/** Che đệ quy các field nhạy cảm trước khi lưu xuống DB. */
export function maskSensitive(value: unknown): Record<string, unknown> | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;

    const result: Record<string, unknown> = {};
    for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
        if (SENSITIVE_FIELDS.includes(key)) {
            result[key] = '***';
        } else if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
            result[key] = maskSensitive(raw);
        } else {
            result[key] = raw;
        }
    }
    return result;
}

/** Gộp body (đã che) với ngữ cảnh bổ sung; cắt bớt khi quá dài để một log không phình bảng. */
export function buildLogMetadata(
    body: unknown,
    extra: Record<string, unknown>,
): Record<string, unknown> | null {
    const masked = maskSensitive(body);
    const payload: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(extra)) {
        if (value !== undefined && value !== null) payload[key] = value;
    }
    if (masked && Object.keys(masked).length > 0) payload.body = masked;
    if (Object.keys(payload).length === 0) return null;

    const serialized = JSON.stringify(payload);
    if (serialized.length > MAX_METADATA_LENGTH) {
        return { truncated: true, preview: serialized.slice(0, MAX_METADATA_LENGTH) };
    }
    return payload;
}

/** `id` của response, nếu handler trả về một bản ghi. */
export function extractResponseId(payload: unknown): string | null {
    if (payload && typeof payload === 'object' && 'id' in payload) {
        const id = payload.id;
        return typeof id === 'string' ? id : null;
    }
    return null;
}
