import { OmitType, PartialType } from '@nestjs/swagger';
import { CreateAttributeDto } from './create-attribute.dto';

/** Giá trị quản lý riêng qua `/admin/attributes/:id/values` vì sản phẩm đang trỏ vào chúng */
export class UpdateAttributeDto extends PartialType(OmitType(CreateAttributeDto, ['values'])) {}
