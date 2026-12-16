/** Phạm vi quyền của API key. Chỉ có quyền đọc — key không bao giờ được ghi dữ liệu. */
export enum ApiKeyScope {
    SYNC_READ = 'sync:read',
}

/** Trạng thái suy ra từ `revokedAt` / `expiresAt`, không lưu cột riêng để khỏi lệch. */
export enum ApiKeyStatus {
    ACTIVE = 'active',
    REVOKED = 'revoked',
    EXPIRED = 'expired',
}
