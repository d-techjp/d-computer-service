import { createServer } from 'node:net';
import type { ConfigService } from '@nestjs/config';
import { MetricsService } from '../application/metrics.service';
import { MetricsServer } from './metrics.server';

async function freePort(): Promise<number> {
    return new Promise((resolve) => {
        const probe = createServer();
        probe.listen(0, () => {
            const address = probe.address();
            const port = typeof address === 'object' && address ? address.port : 0;
            probe.close(() => resolve(port));
        });
    });
}

function configWithPort(port: number): ConfigService {
    return { get: () => port } as unknown as ConfigService;
}

describe('MetricsServer', () => {
    let server: MetricsServer | undefined;

    afterEach(async () => {
        await server?.onApplicationShutdown();
        server = undefined;
    });

    it('phục vụ GET /metrics, còn lại 404', async () => {
        const port = await freePort();
        const metrics = new MetricsService();
        metrics.mail('sent');
        server = new MetricsServer(metrics, configWithPort(port));
        await server.onApplicationBootstrap();

        const ok = await fetch(`http://127.0.0.1:${port}/metrics`);
        expect(ok.status).toBe(200);
        expect(ok.headers.get('content-type')).toContain('text/plain');
        expect(await ok.text()).toContain('dcs_mail_sent_total{outcome="sent"} 1');

        expect((await fetch(`http://127.0.0.1:${port}/`)).status).toBe(404);
        expect((await fetch(`http://127.0.0.1:${port}/metrics`, { method: 'POST' })).status).toBe(
            404,
        );
    });

    it('cổng bị chiếm thì chỉ log lỗi, không làm hỏng app', async () => {
        const port = await freePort();
        const blocker = createServer().listen(port);
        try {
            server = new MetricsServer(new MetricsService(), configWithPort(port));
            await expect(server.onApplicationBootstrap()).resolves.toBeUndefined();
        } finally {
            blocker.close();
        }
    });

    it('METRICS_PORT=0 thì không mở cổng', async () => {
        server = new MetricsServer(new MetricsService(), configWithPort(0));
        await expect(server.onApplicationBootstrap()).resolves.toBeUndefined();
    });
});
