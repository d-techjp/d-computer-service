import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import Stripe from 'stripe';
import type { PosTerminalService } from './application/pos-terminal.service';
import type { StripeCheckoutService } from './application/stripe-checkout.service';
import type { StripeGateway } from './infrastructure/stripe.gateway';
import { StripeWebhookController } from './stripe-webhook.controller';

// Spec chỉ cần kiểu của các service này; module thật kéo theo TypeORM, Redis và gói ESM
jest.mock('./application/pos-terminal.service', () => ({ PosTerminalService: class {} }));
jest.mock('./application/stripe-checkout.service', () => ({ StripeCheckoutService: class {} }));
jest.mock('./infrastructure/stripe.gateway', () => ({ StripeGateway: class {} }));

const SECRET = 'whsec_test_secret';
const sdk = new Stripe('sk_test_fake');
const PAYLOAD = JSON.stringify({
    id: 'evt_1',
    object: 'event',
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_1' } },
});

const sign = (payload: string, secret = SECRET) =>
    sdk.webhooks.generateTestHeaderString({ payload, secret });
const request = (body?: string) =>
    ({ rawBody: body === undefined ? undefined : Buffer.from(body) }) as RawBodyRequest<Request>;

function setup(handledByPos = false) {
    // Kiểm tra chữ ký bằng SDK thật, giống `StripeGateway.constructWebhookEvent`
    const gateway = {
        constructWebhookEvent: jest.fn((rawBody: Buffer, signature: string) =>
            sdk.webhooks.constructEvent(rawBody, signature, SECRET),
        ),
    };
    const pos = { handleWebhookEvent: jest.fn().mockResolvedValue(handledByPos) };
    const checkout = { handleWebhookEvent: jest.fn().mockResolvedValue(undefined) };
    const controller = new StripeWebhookController(
        gateway as unknown as StripeGateway,
        checkout as unknown as StripeCheckoutService,
        pos as unknown as PosTerminalService,
    );
    return { controller, gateway, pos, checkout };
}

describe('StripeWebhookController', () => {
    it('chữ ký đúng thì chuyển sự kiện cho luồng checkout', async () => {
        const { controller, pos, checkout } = setup();

        await expect(controller.handle(request(PAYLOAD), sign(PAYLOAD))).resolves.toEqual({
            received: true,
        });
        expect(pos.handleWebhookEvent).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'evt_1', type: 'checkout.session.completed' }),
        );
        expect(checkout.handleWebhookEvent).toHaveBeenCalledTimes(1);
    });

    it('sự kiện của máy POS thì luồng checkout không xử lý nữa', async () => {
        const { controller, checkout } = setup(true);

        await controller.handle(request(PAYLOAD), sign(PAYLOAD));

        expect(checkout.handleWebhookEvent).not.toHaveBeenCalled();
    });

    it.each([
        ['thiếu chữ ký', request(PAYLOAD), undefined],
        ['thiếu raw body', request(), sign(PAYLOAD)],
    ])('%s thì 400, không đụng tới đơn', async (_label, req, signature) => {
        const { controller, gateway, pos } = setup();

        await expect(controller.handle(req, signature)).rejects.toBeInstanceOf(BadRequestException);
        expect(gateway.constructWebhookEvent).not.toHaveBeenCalled();
        expect(pos.handleWebhookEvent).not.toHaveBeenCalled();
    });

    it.each([
        ['ký bằng secret khác', PAYLOAD, sign(PAYLOAD, 'whsec_other')],
        ['body bị sửa sau khi ký', PAYLOAD.replace('cs_1', 'cs_2'), sign(PAYLOAD)],
        ['chữ ký rác', PAYLOAD, 'not-a-signature'],
    ])('%s thì 400, không xử lý sự kiện', async (_label, body, signature) => {
        const { controller, pos, checkout } = setup();

        await expect(controller.handle(request(body), signature)).rejects.toThrow(
            'Chữ ký Stripe không hợp lệ',
        );
        expect(pos.handleWebhookEvent).not.toHaveBeenCalled();
        expect(checkout.handleWebhookEvent).not.toHaveBeenCalled();
    });

    it('lỗi không phải lỗi chữ ký (chưa cấu hình secret) thì giữ nguyên', async () => {
        const { controller, gateway } = setup();
        gateway.constructWebhookEvent.mockImplementation(() => {
            throw new ServiceUnavailableException('Chưa cấu hình STRIPE_WEBHOOK_SECRET');
        });

        await expect(controller.handle(request(PAYLOAD), sign(PAYLOAD))).rejects.toBeInstanceOf(
            ServiceUnavailableException,
        );
    });

    it('lỗi khi xử lý sự kiện thì ném ra (5xx) để Stripe gửi lại', async () => {
        const { controller, checkout } = setup();
        const failure = new Error('DB sập');
        checkout.handleWebhookEvent.mockRejectedValue(failure);

        await expect(controller.handle(request(PAYLOAD), sign(PAYLOAD))).rejects.toBe(failure);
    });
});
