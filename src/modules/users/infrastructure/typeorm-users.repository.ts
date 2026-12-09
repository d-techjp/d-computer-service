import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import type { RepositoryPage } from '../../../common/interfaces/repository-page.interface';
import { resolveSortColumn } from '../../../common/utils/query.util';
import { UsersRepository } from '../domain/users.repository';
import type { QueryUserDto } from '../dto/query-user.dto';
import { User, UserStatus } from '../entities/user.entity';

const SORTABLE_COLUMNS = [
    'createdAt',
    'updatedAt',
    'username',
    'email',
    'fullName',
    'status',
] as const;

@Injectable()
export class TypeOrmUsersRepository extends UsersRepository {
    constructor(@InjectRepository(User) private readonly repo: Repository<User>) {
        super();
    }

    create(data: Partial<User>): User {
        return this.repo.create(data);
    }

    save(user: User): Promise<User> {
        return this.repo.save(user);
    }

    async search(criteria: QueryUserDto): Promise<RepositoryPage<User>> {
        // `eager` không áp dụng cho QueryBuilder -> phải join tay để có role.code
        const qb = this.repo.createQueryBuilder('user').leftJoinAndSelect('user.role', 'role');

        if (criteria.search) {
            qb.andWhere(
                new Brackets((where) =>
                    where
                        .where('user.username ILIKE :search', { search: `%${criteria.search}%` })
                        .orWhere('user.email ILIKE :search', { search: `%${criteria.search}%` })
                        .orWhere('user.fullName ILIKE :search', { search: `%${criteria.search}%` })
                        .orWhere('user.phone ILIKE :search', { search: `%${criteria.search}%` }),
                ),
            );
        }
        if (criteria.roleCode?.length) {
            qb.andWhere('role.code IN (:...roleCodes)', { roleCodes: criteria.roleCode });
        }
        if (criteria.status) qb.andWhere('user.status = :status', { status: criteria.status });

        const sortBy = resolveSortColumn(criteria.sortBy, SORTABLE_COLUMNS, 'createdAt');
        qb.orderBy(`user.${sortBy}`, criteria.sortOrder).skip(criteria.skip).take(criteria.limit);

        const [items, total] = await qb.getManyAndCount();
        return { items, total };
    }

    findById(id: string): Promise<User | null> {
        return this.repo.findOne({ where: { id } });
    }

    findByLoginWithPassword(login: string): Promise<User | null> {
        return this.repo
            .createQueryBuilder('user')
            .leftJoinAndSelect('user.role', 'role')
            .addSelect('user.password')
            .where('(user.username = :login OR user.email = :login)', {
                login: login.toLowerCase(),
            })
            .getOne();
    }

    findByGoogleId(googleId: string): Promise<User | null> {
        return this.repo.findOne({ where: { googleId } });
    }

    findByEmail(email: string): Promise<User | null> {
        return this.repo.findOne({ where: { email: email.toLowerCase() } });
    }

    async linkGoogle(id: string, googleId: string, hashedPassword: string): Promise<void> {
        await this.repo.update({ id }, { googleId, password: hashedPassword });
    }

    findByIdWithPassword(id: string): Promise<User | null> {
        return this.repo
            .createQueryBuilder('user')
            .leftJoinAndSelect('user.role', 'role')
            .addSelect('user.password')
            .where('user.id = :id', { id })
            .getOne();
    }

    async softRemove(user: User): Promise<void> {
        await this.repo.softRemove(user);
    }

    async updatePassword(id: string, hashedPassword: string): Promise<void> {
        await this.repo.update({ id }, { password: hashedPassword });
    }

    async markLoggedIn(id: string): Promise<void> {
        await this.repo.update({ id }, { lastLoginAt: new Date() });
    }

    existsByUsername(username: string): Promise<boolean> {
        return this.repo.exists({ where: { username: username.toLowerCase() }, withDeleted: true });
    }

    existsByEmail(email: string): Promise<boolean> {
        return this.repo.exists({ where: { email: email.toLowerCase() }, withDeleted: true });
    }

    searchByPhoneDigits(digits: string, roleCode: string, limit: number): Promise<User[]> {
        return this.phoneQuery(roleCode)
            .andWhere(`${PHONE_DIGITS} LIKE :pattern`, { pattern: `%${digits}%` })
            .orderBy('user.updatedAt', 'DESC')
            .take(limit)
            .getMany();
    }

    findByPhoneDigits(digits: string, roleCode: string): Promise<User | null> {
        return this.phoneQuery(roleCode)
            .andWhere(`${PHONE_DIGITS} = :digits`, { digits })
            .orderBy('user.createdAt', 'ASC')
            .getOne();
    }

    findActiveStaff(customerRoleCode: string): Promise<User[]> {
        return this.repo
            .createQueryBuilder('user')
            .leftJoinAndSelect('user.role', 'role')
            .where('role.code <> :customerRoleCode', { customerRoleCode })
            .andWhere('user.status = :status', { status: UserStatus.ACTIVE })
            .orderBy('user.fullName', 'ASC')
            .getMany();
    }

    private phoneQuery(roleCode: string) {
        return this.repo
            .createQueryBuilder('user')
            .leftJoinAndSelect('user.role', 'role')
            .where('role.code = :roleCode', { roleCode })
            .andWhere('user.phone IS NOT NULL');
    }
}

/** Số điện thoại chỉ còn chữ số — khách nhập kiểu nào cũng so được với nhau. */
const PHONE_DIGITS = `regexp_replace("user"."phone", '[^0-9]', '', 'g')`;
