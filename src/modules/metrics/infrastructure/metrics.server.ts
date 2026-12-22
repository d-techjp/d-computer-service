import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import {
    Injectable,
    Logger,
    type OnApplicationBootstrap,
    type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MetricsService } from '../application/metrics.service';

/**
 * `/metrics` chạy trên một HTTP server riêng, KHÔNG nằm trong app Nest: cổng API (3030) đang
 * publish ra internet, còn cổng này chỉ Prometheus trong network Docker gọi được — không cần
 * guard/token, và không có route nào lộ qua nginx.
 */
@Injectable()
export class MetricsServer implements OnApplicationBootstrap, OnApplicationShutdown {
    private readonly logger = new Logger(MetricsServer.name);
    private server: Server | null = null;

    constructor(
        private readonly metrics: MetricsService,
        private readonly configService: ConfigService,
    ) {}

    async onApplicationBootstrap(): Promise<void> {
        const port = this.configService.get<number>('metrics.port', 0);
        if (!port) {
            this.logger.log('METRICS_PORT=0 — không mở /metrics');
            return;
        }

        const server = createServer((req, res) => void this.handle(req, res));
        try {
            await new Promise<void>((resolve, reject) => {
                server.once('error', reject);
                server.listen(port, resolve);
            });
            this.server = server;
            this.logger.log(`Prometheus metrics tại :${port}/metrics`);
        } catch (error) {
            // Mất metrics không được kéo sập API (vd. cổng bị chiếm khi chạy 2 bản dev)
            this.logger.error(
                `Không mở được cổng metrics ${port}: ${error instanceof Error ? error.message : String(error)}`,
            );
        }
    }

    async onApplicationShutdown(): Promise<void> {
        const server = this.server;
        if (!server) return;
        await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
        if (req.method !== 'GET' || req.url?.split('?')[0] !== '/metrics') {
            res.writeHead(404).end();
            return;
        }
        try {
            const body = await this.metrics.render();
            res.writeHead(200, { 'Content-Type': this.metrics.contentType }).end(body);
        } catch (error) {
            this.logger.error(
                `Render metrics lỗi: ${error instanceof Error ? error.message : String(error)}`,
            );
            res.writeHead(500).end();
        }
    }
}
