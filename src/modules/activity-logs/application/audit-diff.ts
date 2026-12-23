/** Giá trị đã chuẩn hoá để lưu JSON và so sánh: không còn Date, undefined hay object lồng. */
export type AuditValue = string | number | boolean | null | string[];

/** Ảnh chụp một đối tượng tại một thời điểm: tên để hiển thị + các trường theo dõi. */
export interface AuditSnapshot {
    name: string | null;
    values: Record<string, AuditValue>;
    /** Id đối tượng cha có trang riêng trên admin (biến thể → sản phẩm), để log dẫn link được. */
    ownerId?: string;
}

export interface AuditChange {
    field: string;
    /**
     * Phần tử con mà trường này thuộc về (vd. SKU của biến thể khi sửa nhiều biến thể
     * một lượt). Vắng mặt khi trường thuộc chính đối tượng của log.
     */
    target?: string;
    before: AuditValue;
    after: AuditValue;
}

/** Khoá snapshot dạng `field@target` — xem `AuditChange.target`. */
const TARGET_SEPARATOR = '@';

export function targetKey(field: string, target: string): string {
    return `${field}${TARGET_SEPARATOR}${target}`;
}

export function normalizeAuditValue(value: unknown): AuditValue {
    if (value === undefined || value === null) return null;
    if (value instanceof Date) return value.toISOString();
    if (Array.isArray(value)) return value.map((item) => String(item)).sort();
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        return value;
    }
    return JSON.stringify(value);
}

function isSame(left: AuditValue, right: AuditValue): boolean {
    return JSON.stringify(left) === JSON.stringify(right);
}

/**
 * Các trường khác nhau giữa hai ảnh chụp. Khoá chỉ có ở một bên (biến thể vừa thêm /
 * vừa xoá trong lần sửa hàng loạt) vẫn được tính, bên thiếu coi là `null`.
 */
export function diffSnapshots(before: AuditSnapshot, after: AuditSnapshot): AuditChange[] {
    const keys = new Set([...Object.keys(before.values), ...Object.keys(after.values)]);
    const changes: AuditChange[] = [];

    for (const key of keys) {
        const from = before.values[key] ?? null;
        const to = after.values[key] ?? null;
        if (isSame(from, to)) continue;

        const separatorAt = key.indexOf(TARGET_SEPARATOR);
        changes.push(
            separatorAt === -1
                ? { field: key, before: from, after: to }
                : {
                      field: key.slice(0, separatorAt),
                      target: key.slice(separatorAt + 1),
                      before: from,
                      after: to,
                  },
        );
    }
    return changes;
}
