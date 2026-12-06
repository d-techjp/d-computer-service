import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import { UsersService } from '../../users/application/users.service';
import { PcBuildsRepository } from '../domain/pc-builds.repository';
import type { CreatePcBuildDto } from '../dto/create-pc-build.dto';
import type {
    PcBuildCustomerDto,
    PcBuildDetailDto,
    PcBuildListItemDto,
} from '../dto/pc-build-response.dto';
import type { QueryPcBuildDto } from '../dto/query-pc-build.dto';
import type { UpdatePcBuildDto } from '../dto/update-pc-build.dto';
import type { PcBuildItem } from '../entities/pc-build-item.entity';
import type { PcBuild } from '../entities/pc-build.entity';
import { buildPcBuildCode } from './pc-build-code';
import { PcBuildComponentsService } from './pc-build-components.service';
import { orderSummaryOf } from './pc-build-order-summary';
import { computePcBuildTotals, includedTaxOf } from './pc-build-pricing';

const COPY_SUFFIX = ' (bản sao)';
const MAX_NAME_LENGTH = 150;

/** Cấu hình Build PC soạn tại quầy: lưu, sửa, nhân bản, xem kèm cảnh báo tồn/giá. */
@Injectable()
export class PcBuildsService {
    constructor(
        private readonly repository: PcBuildsRepository,
        private readonly components: PcBuildComponentsService,
        private readonly usersService: UsersService,
    ) {}

    async findAll(query: QueryPcBuildDto): Promise<PaginatedResult<PcBuildListItemDto>> {
        const page = await this.repository.search(query);
        const orders = await this.repository.findOrdersByBuild(
            page.items.map(({ build }) => build.id),
        );
        const items = page.items.map(({ build, itemCount }) => ({
            ...this.withoutRelations(build),
            itemCount,
            orders: (orders.get(build.id) ?? []).map(orderSummaryOf),
            createdByName: build.createdBy?.fullName ?? null,
        }));
        return new PaginatedResult(items, page.total, query.page, query.limit);
    }

    async findOne(id: string): Promise<PcBuildDetailDto> {
        const build = await this.findOrFail(id);
        const orders = await this.repository.findOrdersByBuild([id]);
        return {
            ...this.withoutRelations(build),
            items: await this.components.withLiveState(build.items ?? []),
            includedTax: includedTaxOf(build.total),
            orders: (orders.get(id) ?? []).map(orderSummaryOf),
            createdByName: build.createdBy?.fullName ?? null,
            updatedByName: build.updatedBy?.fullName ?? null,
        };
    }

    async create(dto: CreatePcBuildDto, userId: string): Promise<PcBuildDetailDto> {
        const items = await this.components.resolveItems(dto.items);
        const build = this.repository.create({
            code: buildPcBuildCode(new Date(), await this.repository.nextCodeSequence()),
            name: dto.name,
            note: dto.note || null,
            createdById: userId,
            updatedById: userId,
            ...(await this.resolveCustomer(dto)),
            ...this.totalsOf(items, dto.assemblyFee),
        });
        const saved = await this.repository.saveWithItems(build, items);
        return this.findOne(saved.id);
    }

    async update(id: string, dto: UpdatePcBuildDto, userId: string): Promise<PcBuildDetailDto> {
        const build = await this.findOrFail(id);
        const items = dto.items ? await this.components.resolveItems(dto.items) : undefined;

        if (dto.name !== undefined) build.name = dto.name;
        if (dto.note !== undefined) build.note = dto.note || null;
        if (this.touchesCustomer(dto)) Object.assign(build, await this.resolveCustomer(dto));
        Object.assign(
            build,
            this.totalsOf(items ?? build.items, dto.assemblyFee ?? build.assemblyFee),
        );
        build.updatedById = userId;

        await this.repository.saveWithItems(build, items);
        return this.findOne(id);
    }

    /** Bản sao lấy lại giá hiện tại; linh kiện đã bị xoá thì báo lỗi thay vì âm thầm bỏ */
    async duplicate(id: string, userId: string): Promise<PcBuildDetailDto> {
        const source = await this.findOrFail(id);
        const items = source.items ?? [];
        const removed = items.filter((item) => !item.variantId).map((item) => item.sku);
        if (removed.length > 0) {
            throw new BadRequestException(
                `Không nhân bản được: linh kiện đã bị xoá (${removed.join(', ')})`,
            );
        }
        const name = `${source.name}${COPY_SUFFIX}`.slice(0, MAX_NAME_LENGTH);
        return this.create(
            {
                name,
                customerId: source.customerId ?? undefined,
                customerName: source.customerName,
                customerPhone: source.customerPhone,
                customerAddress: source.customerAddress,
                assemblyFee: source.assemblyFee,
                note: source.note ?? undefined,
                items: items.map((item) => ({
                    variantId: item.variantId as string,
                    quantity: item.quantity,
                })),
            },
            userId,
        );
    }

    async remove(id: string): Promise<void> {
        await this.repository.softRemove(await this.findOrFail(id));
    }

    async searchCustomers(phone: string): Promise<PcBuildCustomerDto[]> {
        const users = await this.usersService.searchCustomersByPhone(phone);
        return users.map(({ id, fullName, phone: userPhone, email }) => ({
            id,
            fullName,
            phone: userPhone,
            email,
        }));
    }

    private async findOrFail(id: string): Promise<PcBuild> {
        const build = await this.repository.findById(id);
        if (!build) throw new NotFoundException('Không tìm thấy cấu hình Build PC');
        return build;
    }

    private totalsOf(items: Partial<PcBuildItem>[], assemblyFee: number) {
        const {
            partsTotal,
            assemblyFee: fee,
            total,
        } = computePcBuildTotals(
            items.map((item) => ({ unitPrice: item.unitPrice ?? 0, quantity: item.quantity ?? 0 })),
            assemblyFee,
        );
        return { partsTotal, assemblyFee: fee, total };
    }

    /** Có gửi bất kỳ trường khách nào thì coi như thay cả cụm thông tin khách */
    private touchesCustomer(dto: UpdatePcBuildDto): boolean {
        return (
            dto.customerId !== undefined ||
            dto.customerName !== undefined ||
            dto.customerPhone !== undefined ||
            dto.customerAddress !== undefined
        );
    }

    /**
     * Khách có tài khoản: kiểm tra đúng là khách hàng, ô tên/SĐT để trống thì lấy
     * từ tài khoản. Khách vãng lai: chỉ giữ tên/SĐT nhập tay — báo giá không tự
     * tạo tài khoản (khác POS), vì khách có thể không mua.
     */
    private async resolveCustomer(dto: UpdatePcBuildDto) {
        const customer = dto.customerId
            ? await this.usersService.findCustomer(dto.customerId)
            : null;
        return {
            customerId: customer?.id ?? null,
            customerName: dto.customerName || customer?.fullName || '',
            customerPhone: dto.customerPhone || customer?.phone || '',
            customerAddress: dto.customerAddress ?? '',
        };
    }

    private withoutRelations(build: PcBuild): PcBuild {
        const {
            createdBy: _createdBy,
            updatedBy: _updatedBy,
            customer: _customer,
            ...rest
        } = build;
        return rest;
    }
}
