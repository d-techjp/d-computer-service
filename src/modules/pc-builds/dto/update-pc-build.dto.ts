import { PartialType } from '@nestjs/swagger';
import { CreatePcBuildDto } from './create-pc-build.dto';

/**
 * `items` gửi lên THAY THẾ nguyên danh sách và mọi đơn giá được lấy lại theo giá
 * hiện tại. Không gửi `items` thì giữ nguyên linh kiện lẫn đơn giá snapshot.
 */
export class UpdatePcBuildDto extends PartialType(CreatePcBuildDto) {}
