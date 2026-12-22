# Giám sát D-Tech (dcs-monitoring)

Prometheus + Alertmanager (→ Telegram) + Loki + Alloy + Grafana, cùng các exporter:
node-exporter, cAdvisor, postgres-exporter, redis-exporter, blackbox.

- Trên VPS: `/var/www/dcs-monitoring`, compose project `dcs-monitoring`.
- Thư mục này nằm trong `paths-ignore` của CI và trong `.dockerignore`: sửa ở đây **không** deploy backend.
- Không service nào publish port ra `0.0.0.0`. Prometheus `127.0.0.1:9090` và Grafana `127.0.0.1:3300`
  chỉ để xem qua SSH tunnel: `ssh -L 3300:127.0.0.1:3300 -L 9090:127.0.0.1:9090 root@<vps>`.

## Cảnh báo có sẵn

| Nguồn | Alert | Khi nào |
|---|---|---|
| Prometheus | `TargetDown` | một exporter/scrape target chết > 2 phút |
| Prometheus | `SiteDown` / `SiteSlow` | probe storefront/admin/API lỗi > 2 phút / chậm > 3s trong 10 phút |
| Prometheus | `SslCertExpiringSoon` | cert phía Cloudflare còn < 14 ngày (origin dùng Cloudflare Origin Certificate 15 năm) |
| Prometheus | `HostDiskAlmostFull` / `HostMemoryLow` / `HostCpuHigh` | disk > 85%, RAM trống < 10%, CPU > 90% |
| Prometheus | `ContainerRestarting` | container khởi động lại > 2 lần / 15 phút |
| Prometheus | `PostgresDown` / `PostgresTooManyConnections` / `RedisDown` | DB/Redis chết hoặc gần hết connection |
| Prometheus | `BackupStale` / `BackupMetricMissing` | backup không thành công > 26 giờ |
| Loki | `BackupScriptError` | `backup-dcs.log` có dòng error/failed |
| App | `ApiHighErrorRate` / `ApiSlow` | 5xx > 2% (khi có traffic) / p95 > 1.5s |
| App | `StripeWebhookFailing` / `StripeWebhookRejected` | webhook trả 5xx / 400 liên tục (sai `STRIPE_WEBHOOK_SECRET`) |
| App | `OrderAutoRefunded` / `StripeRefundFailed` | đã tự hoàn tiền (liên hệ khách) / hoàn tiền lỗi |
| App | `MailSendFailing` / `MailNotConfigured` | Resend lỗi > 2 lần/30 phút / email bị bỏ qua vì thiếu cấu hình |
| App | `LoginBruteForce` / `NodeEventLoopLag` | > 30 lần đăng nhập sai/10 phút / event loop trễ > 0.5s |
| App | `ApiKeyRateLimited` / `ApiKeyHighRate` | một API key bị chặn 429 (> 60 req/phút) / gọi > 20 req/phút suốt 15 phút |
| App | `SyncApiInvalidKey` | > 10 lần gọi `/sync/*` bằng key sai/thu hồi trong 15 phút |

Tin nhắn Telegram dùng mẫu `alertmanager/templates/telegram.tmpl` (giờ Nhật, link dashboard lấy từ
`GF_ROOT_URL`). Rule mới cần đủ annotation: `title` (tiêu đề ngắn), `summary` (chuyện gì xảy ra),
`action` (cần làm gì) và `dashboard` (`dtech-overview` hoặc `dtech-infra`).

## Metrics & log của backend

- Backend mở `/metrics` ở cổng **9464** (`METRICS_PORT`) trên server HTTP riêng, không publish ra host;
  Prometheus scrape qua network `d-computer`. Cổng API 3030 không có `/metrics`.
- Metric chính: `http_request_duration_seconds{method,route,status_code}` (route là template,
  request lạ gom vào `route="unmatched"`), `dcs_orders_placed_total{channel,source}`,
  `dcs_order_status_changes_total{from,to}`, `dcs_stripe_refunds_total{outcome}`,
  `dcs_mail_sent_total{outcome}`, `dcs_api_key_requests_total{key,route,status_code}` (key = prefix công
  khai của API key, có cả request bị chặn 403/429), cùng metric mặc định của Node (`process_*`, `nodejs_*`).
- Log là JSON một dòng (pino). Mỗi response có header `x-request-id`; mọi log trong request đó mang
  cùng `reqId`. Tra trên Grafana → Explore → Loki:

```logql
{container="d-computer-service", level="error"}                       # lỗi gần đây
{container="d-computer-service"} | reqId="<x-request-id từ response>"  # toàn bộ log của 1 request
{container="d-computer-service"} | json | res_statusCode >= 500        # request trả 5xx
{container="d-computer-service"} | json | apiKey="dcs_live_xxxxxx"     # mọi request của 1 API key
```

**Thứ tự deploy:** deploy backend có `METRICS_PORT` trước (push `main` = deploy production), rồi mới
dựng/cập nhật stack này; ngược lại Prometheus sẽ báo `TargetDown` cho job `d-computer-service`.

## Dashboard

Folder **D-Tech** trong Grafana, nạp từ `grafana/dashboards/*.json`:

- **D-Tech · Tổng quan**: website UP/DOWN, cảnh báo đang bật, hạn SSL, backup gần nhất; API (request
  theo mã, tỉ lệ 5xx, độ trễ, route chậm/lỗi); đơn mới theo kênh/nguồn, email, hoàn tiền tự động;
  RAM/CPU/event loop của Node; log lỗi của backend.
- **D-Tech · Hạ tầng**: CPU/RAM/disk/mạng VPS, RAM/CPU từng container, PostgreSQL, Redis, probe website.

Số đơn/email chỉ đếm từ lúc backend có metrics, và panel trống cho tới khi có sự kiện đầu tiên.
Dashboard khoá sửa trên UI: sửa trong `grafana/build_dashboards.py`, chạy
`python3 monitoring/grafana/build_dashboards.py`, commit cả JSON rồi rsync lên VPS (Grafana tự nạp
trong ~10 giây, không cần restart).

## Deploy lần đầu

### 1. Chuẩn bị trên VPS

```bash
mkdir -p /var/www/dcs-monitoring /var/lib/node_exporter/textfile
# Copy thư mục monitoring/ lên (từ máy dev)
rsync -av --delete --exclude .env monitoring/ root@<vps>:/var/www/dcs-monitoring/
cd /var/www/dcs-monitoring && cp .env.example .env && chmod 600 .env   # rồi điền giá trị
```

### 2. User Postgres chỉ để giám sát

Chạy trong `/var/www/dcs-monitoring` sau khi đã có `.env`. Mật khẩu sinh dạng hex: ký tự `!` làm bash
báo `event not found`, còn `@ : / ?` làm hỏng URL của `PG_EXPORTER_DSN`. Mật khẩu chỉ nằm trong `.env`.

```bash
PW=$(openssl rand -hex 24)
PGU=$(docker exec smsf-db printenv POSTGRES_USER)   # superuser không phải "postgres" (hiện là admin)
docker exec smsf-db psql -U "$PGU" -d postgres -c "CREATE USER dcs_monitor WITH PASSWORD '$PW';"   # đã có → ALTER USER
docker exec smsf-db psql -U "$PGU" -d postgres -c "GRANT pg_monitor TO dcs_monitor;"
sed -i "s|^PG_EXPORTER_DSN=.*|PG_EXPORTER_DSN=postgresql://dcs_monitor:${PW}@smsf-db:5432/d_computer_service?sslmode=disable|" .env
unset PW PGU
grep -c '^PG_EXPORTER_DSN=postgresql://dcs_monitor:[0-9a-f]\{48\}@' .env   # ra 1 là đúng
```

### 3. Cho backup báo thành công

Thêm vào **cuối** `/usr/local/bin/backup-dcs.sh`, ngay sau bước pg_dump/upload R2 thành công
(script nên có `set -euo pipefail` để lỗi thì không chạy tới dòng này):

```bash
# Báo Prometheus: ghi file tạm rồi mv để node-exporter không đọc phải file ghi dở
TEXTFILE=/var/lib/node_exporter/textfile/dcs_backup.prom
echo "dcs_backup_last_success_timestamp_seconds $(date +%s)" > "$TEXTFILE.$$"
mv "$TEXTFILE.$$" "$TEXTFILE"
```

### 4. Grafana qua nginx-gateway

`dcs-grafana` join network `rampo-monitor` (nginx-gateway và nginx-ui đã ở trong đó). **Không xoá network này.**

Chỉ thêm upstream **sau khi** `dcs-grafana` đã chạy: nginx resolve tên upstream lúc nạp config, tên
không tồn tại thì `nginx -t` fail và nginx không khởi động lại được (kéo sập luôn d-techjp.com).

```nginx
# conf.d/10-upstreams.conf
upstream dcs_grafana {
    server dcs-grafana:3000;
}
```

Vhost `grafana.d-techjp.com` (nhớ sửa `GF_ROOT_URL`) theo mẫu `admin.d-techjp.com.conf`, với
`proxy_pass http://dcs_grafana;` và `proxy_set_header Host $host;`.

Lưu ý tương tự khi gỡ container nào khác (ví dụ smsf-fe/smsf-be): xoá upstream của nó trong
`10-upstreams.conf` **trước** rồi mới xoá container.

### 5. Chuyển từ stack cũ (`/var/www/monitoring`)

Stack cũ chiếm tên container `grafana`, `prometheus`… nhưng stack mới dùng tên `dcs-*` và volume
`dcs-monitoring_*`, nên hai stack chạy song song được (cổng không trùng vì stack mới không publish port public).

```bash
cd /var/www/dcs-monitoring
docker compose config --quiet && docker compose up -d
docker compose ps
# Kiểm tra: Prometheus → Status → Targets đều UP; Grafana Explore → Loki thấy log container
# Thử Telegram:
docker exec dcs-alertmanager amtool alert add TestAlert severity=warning \
    --annotation=summary="Thử kênh Telegram" --alertmanager.url=http://localhost:9093
```

Chạy ổn thì **tắt** stack cũ nhưng giữ volume để có đường lui:

```bash
cd /var/www/monitoring && docker compose down     # KHÔNG thêm -v
```

Sau khoảng 1 tuần không cần quay lại thì mới xoá hẳn:
`docker volume rm monitoring_grafana_data monitoring_loki_data monitoring_prometheus_data monitoring_promtail_positions`
(network `rampo-monitor` giữ lại: Grafana mới dùng nó).

## Cập nhật config

Dùng khi sửa config về sau (thêm rule, thêm URL probe…). Chạy mục "Kiểm tra config ở máy dev" trước.

```bash
# Chép lên VPS, giữ nguyên .env (chứa token/mật khẩu chỉ có trên VPS)
rsync -av --delete --exclude .env monitoring/ root@<vps>:/var/www/dcs-monitoring/
ssh root@<vps> 'cd /var/www/dcs-monitoring && docker compose up -d'
```

`docker compose up -d` chỉ tạo lại container khi `docker-compose.yml` đổi; sửa file config được mount
vào thì phải tự nạp lại tuỳ dịch vụ:

| Sửa file | Cách nạp lại (chạy trong `/var/www/dcs-monitoring`) |
|---|---|
| `prometheus/prometheus.yml`, `prometheus/rules/*` | `curl -s -X POST http://127.0.0.1:9090/-/reload` |
| `prometheus/targets/*`, `loki/rules/*`, `grafana/dashboards/*` | Tự nạp sau ≤ 1 phút |
| `alertmanager/*`, `loki/config.yml`, `alloy/*`, `blackbox/*`, `grafana/provisioning/*` | `docker compose restart <service>` |

## Kiểm tra config ở máy dev

Bắt lỗi cú pháp/nội dung trước khi đẩy lên: config sai thì container trên VPS không lên, hoặc tệ hơn là
rule không nạp và mất cảnh báo mà không ai hay.

```bash
cd monitoring
docker run --rm -v "$PWD/prometheus:/etc/prometheus" --entrypoint promtool prom/prometheus:v3.5.0 \
    check config /etc/prometheus/prometheus.yml          # kiểm luôn rules/*.yml
docker run --rm -v "$PWD/loki:/etc/loki" grafana/loki:3.5.3 -config.file=/etc/loki/config.yml -verify-config
docker run --rm -v "$PWD/alloy:/etc/alloy" grafana/alloy:v1.10.0 validate /etc/alloy/config.alloy
# Alertmanager: thay placeholder bằng giá trị giả rồi kiểm qua stdin
sed -e 's/__TELEGRAM_BOT_TOKEN__/123:fake/' -e 's/__TELEGRAM_CHAT_ID__/-100123/' \
    alertmanager/alertmanager.yml.tmpl \
  | docker run --rm -i --entrypoint sh prom/alertmanager:v0.28.1 \
    -c 'cat > /tmp/am.yml && amtool check-config /tmp/am.yml'
# máy dev không có .env: truyền giá trị giả cho các biến bắt buộc
GF_ADMIN_PASSWORD=x TELEGRAM_BOT_TOKEN=x TELEGRAM_CHAT_ID=x PG_EXPORTER_DSN=x \
    docker compose --env-file .env.example config --quiet
```
