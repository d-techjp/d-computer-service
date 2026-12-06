import { Injectable, NotFoundException } from '@nestjs/common';
import { ProductAttributesRepository } from '../domain/product-attributes.repository';
import type {
    CreateAttributeValueDto,
    UpdateAttributeValueDto,
} from '../dto/attribute-value-input.dto';
import type { CreateAttributeDto } from '../dto/create-attribute.dto';
import type { UpdateAttributeDto } from '../dto/update-attribute.dto';
import type { AttributeValue } from '../entities/attribute-value.entity';
import type { ProductAttribute } from '../entities/product-attribute.entity';

/**
 * CRUD thuộc tính + giá trị chuẩn. Trùng mã thuộc tính / trùng giá trị trong cùng
 * thuộc tính do unique index chặn, `AllExceptionsFilter` tự đổi thành 409.
 */
@Injectable()
export class ProductAttributesService {
    constructor(private readonly repository: ProductAttributesRepository) {}

    findAll(): Promise<ProductAttribute[]> {
        return this.repository.findAll();
    }

    async findOne(id: string): Promise<ProductAttribute> {
        const attribute = await this.repository.findById(id);
        if (!attribute) throw new NotFoundException('Không tìm thấy thuộc tính');
        return attribute;
    }

    create(dto: CreateAttributeDto): Promise<ProductAttribute> {
        const { values = [], ...data } = dto;
        return this.repository.createWithValues(data, values);
    }

    async update(id: string, dto: UpdateAttributeDto): Promise<ProductAttribute> {
        const attribute = await this.findOne(id);
        Object.assign(attribute, dto);
        await this.repository.saveAttribute(attribute);
        return this.findOne(id);
    }

    /** Xoá cả giá trị, bộ lọc của danh mục và gán ở sản phẩm (FK cascade) */
    async remove(id: string): Promise<void> {
        await this.findOne(id);
        await this.repository.deleteAttribute(id);
    }

    async addValue(attributeId: string, dto: CreateAttributeValueDto): Promise<AttributeValue> {
        await this.findOne(attributeId);
        const position = dto.position ?? (await this.repository.nextValuePosition(attributeId));
        return this.repository.saveValue({ attributeId, value: dto.value, position });
    }

    async updateValue(
        attributeId: string,
        valueId: string,
        dto: UpdateAttributeValueDto,
    ): Promise<AttributeValue> {
        const value = await this.findValue(attributeId, valueId);
        Object.assign(value, dto);
        return this.repository.saveValue(value);
    }

    /** Sản phẩm đang gắn giá trị này mất luôn gán đó (FK cascade) */
    async removeValue(attributeId: string, valueId: string): Promise<void> {
        await this.findValue(attributeId, valueId);
        await this.repository.deleteValue(valueId);
    }

    private async findValue(attributeId: string, valueId: string): Promise<AttributeValue> {
        const value = await this.repository.findValue(attributeId, valueId);
        if (!value) throw new NotFoundException('Không tìm thấy giá trị thuộc tính');
        return value;
    }
}
