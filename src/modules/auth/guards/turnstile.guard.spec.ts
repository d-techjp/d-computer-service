import { BadRequestException, type ExecutionContext } from '@nestjs/common';
import type { TurnstileGateway } from '../infrastructure/turnstile.gateway';
import { TurnstileGuard } from './turnstile.guard';

function setup(body: unknown) {
    const verify = jest.fn().mockResolvedValue(undefined);
    const guard = new TurnstileGuard({ verify } as unknown as TurnstileGateway);
    const context = {
        switchToHttp: () => ({ getRequest: () => ({ body, ip: '1.2.3.4' }) }),
    } as unknown as ExecutionContext;
    return { run: () => guard.canActivate(context), verify };
}

describe('TurnstileGuard', () => {
    it('gửi token và IP của request cho Cloudflare xác minh', async () => {
        const { run, verify } = setup({ captchaToken: 'token-1' });

        await expect(run()).resolves.toBe(true);
        expect(verify).toHaveBeenCalledWith('token-1', '1.2.3.4');
    });

    it.each([
        ['không có body', undefined],
        ['thiếu captchaToken', {}],
        ['captchaToken không phải chuỗi', { captchaToken: { $ne: '' } }],
    ])('%s thì xác minh với token rỗng (gateway sẽ từ chối)', async (_label, body) => {
        const { run, verify } = setup(body);

        await run();

        expect(verify).toHaveBeenCalledWith(undefined, '1.2.3.4');
    });

    it('xác minh thất bại thì chặn request', async () => {
        const { run, verify } = setup({ captchaToken: 'bad' });
        verify.mockRejectedValue(new BadRequestException('Xác minh chống bot thất bại'));

        await expect(run()).rejects.toBeInstanceOf(BadRequestException);
    });
});
