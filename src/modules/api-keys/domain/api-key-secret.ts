import { createHash, randomBytes } from 'node:crypto';
import { ApiKeyStatus } from '../enums/api-key.enum';

const KEY_PREFIX = 'dcs_live_';
const SECRET_BYTES = 32;
const VISIBLE_SECRET_CHARS = 6;

export interface GeneratedApiKey {
    /** Key đầy đủ — chỉ trả cho người tạo đúng một lần. */
    plainKey: string;
    prefix: string;
    keyHash: string;
}

/**
 * SHA-256 là đủ, không cần bcrypt: key là 256 bit ngẫu nhiên nên không dò được,
 * mà hash phải tính ở mọi request nên cần nhanh và tra được bằng index.
 */
export const hashApiKey = (plainKey: string): string =>
    createHash('sha256').update(plainKey).digest('hex');

export const generateApiKey = (): GeneratedApiKey => {
    const plainKey = `${KEY_PREFIX}${randomBytes(SECRET_BYTES).toString('base64url')}`;
    return {
        plainKey,
        prefix: plainKey.slice(0, KEY_PREFIX.length + VISIBLE_SECRET_CHARS),
        keyHash: hashApiKey(plainKey),
    };
};

export const resolveApiKeyStatus = (
    key: { revokedAt: Date | null; expiresAt: Date | null },
    now: Date = new Date(),
): ApiKeyStatus => {
    if (key.revokedAt) return ApiKeyStatus.REVOKED;
    if (key.expiresAt && key.expiresAt <= now) return ApiKeyStatus.EXPIRED;
    return ApiKeyStatus.ACTIVE;
};
