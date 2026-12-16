import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SyncQueryDto } from './sync-query.dto';

const parse = async (queryString: string) => {
    const dto = plainToInstance(SyncQueryDto, Object.fromEntries(new URLSearchParams(queryString)));
    return { dto, errors: await validate(dto) };
};

describe('SyncQueryDto.updatedSince', () => {
    it.each([
        ['dấu + không mã hoá', '2026-12-01T00:00:00+09:00', '2026-12-01T00:00:00+09:00'],
        ['dấu + đã mã hoá', '2026-12-01T00:00:00%2B09:00', '2026-12-01T00:00:00+09:00'],
        ['giờ UTC', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z'],
        ['chỉ có ngày', '2026-12-01', '2026-12-01'],
    ])('nhận %s', async (_label, input, expected) => {
        const { dto, errors } = await parse(`updatedSince=${input}`);
        expect(errors).toHaveLength(0);
        expect(dto.updatedSince).toBe(expected);
    });

    it('vẫn từ chối chuỗi không phải ngày giờ', async () => {
        expect((await parse('updatedSince=hom-qua')).errors).toHaveLength(1);
    });
});
