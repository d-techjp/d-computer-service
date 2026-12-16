import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, type TransformFnParams } from 'class-transformer';
import { IsInt, IsISO8601, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { toInteger } from '../../../common/transformers/transform.helpers';

export const SYNC_DEFAULT_LIMIT = 100;
export const SYNC_MAX_LIMIT = 200;
const SYNC_MAX_PAGE = 100_000;

/**
 * Dấu `+` của múi giờ không mã hoá thành `%2B` thì tới đây đã thành khoảng trắng
 * ("...T00:00:00 09:00"). Nhiều công cụ và thư viện HTTP quên bước này nên tự sửa lại.
 */
const restoreTimezonePlus = ({ value }: TransformFnParams): unknown => {
    const raw: unknown = value;
    return typeof raw === 'string' ? raw.replace(/(T\S+) (\d{2}:?\d{2})$/, '$1+$2') : raw;
};

/** Không kế thừa `PaginationQueryDto`: feed có thứ tự cố định, không nhận search/sortBy. */
export class SyncQueryDto {
    @ApiPropertyOptional({
        example: '2026-12-01T00:00:00+09:00',
        description:
            'Chỉ lấy bản ghi cập nhật từ thời điểm này (ISO 8601, kèm múi giờ). Dùng cho lần ' +
            'gọi đầu; bỏ trống = lấy từ đầu. Bị bỏ qua khi có `cursor`.',
    })
    @Transform(restoreTimezonePlus)
    @IsISO8601({ strict: true })
    @IsOptional()
    updatedSince?: string;

    @ApiPropertyOptional({
        description: '`nextCursor` của lần gọi trước — đọc tiếp ngay sau vị trí đó',
    })
    @IsString()
    @MaxLength(200)
    @IsOptional()
    cursor?: string;

    @ApiPropertyOptional({
        default: 1,
        minimum: 1,
        description:
            'Lật trang để xem / đối chiếu. Đồng bộ định kỳ thì dùng `cursor`: dữ liệu đổi giữa ' +
            'hai lần gọi làm lật trang bị sót. Không dùng chung với `cursor`',
    })
    @Transform(toInteger)
    @IsInt()
    @Min(1)
    @Max(SYNC_MAX_PAGE)
    @IsOptional()
    page: number = 1;

    @ApiPropertyOptional({ default: SYNC_DEFAULT_LIMIT, minimum: 1, maximum: SYNC_MAX_LIMIT })
    @Transform(toInteger)
    @IsInt()
    @Min(1)
    @Max(SYNC_MAX_LIMIT)
    @IsOptional()
    limit: number = SYNC_DEFAULT_LIMIT;
}
