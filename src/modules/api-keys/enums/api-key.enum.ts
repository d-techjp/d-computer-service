/** Phạm vi quyền của API key. Quyền ghi phải chọn riêng lúc tạo, mặc định chỉ đọc. */
export enum ApiKeyScope {
    SYNC_READ = 'sync:read',
    /** Tạo sản phẩm nháp và nhập / xuất kho. Không sửa, xoá được gì. */
    SYNC_WRITE = 'sync:write',
}

/** Trạng thái suy ra từ `revokedAt` / `expiresAt`, không lưu cột riêng để khỏi lệch. */
export enum ApiKeyStatus {
    ACTIVE = 'active',
    REVOKED = 'revoked',
    EXPIRED = 'expired',
}
