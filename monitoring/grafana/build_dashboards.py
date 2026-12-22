"""Sinh dashboard Grafana cho dcs-monitoring vào grafana/dashboards/.

File JSON là thứ Grafana đọc, nhưng nguồn để sửa là script này (JSON sinh ra dài, sửa tay dễ lệch
gridPos/id). Sửa xong chạy: python3 monitoring/grafana/build_dashboards.py rồi commit cả JSON.
"""
import json
import sys
from pathlib import Path

PROM = {"type": "prometheus", "uid": "prometheus"}
LOKI = {"type": "loki", "uid": "loki"}
APP = 'job="d-computer-service"'


class Layout:
    def __init__(self):
        self.y = 0
        self.x = 0
        self.row_h = 0
        self.panels = []
        self.next_id = 1

    def _place(self, w, h):
        if self.x + w > 24:
            self.y += self.row_h
            self.x = 0
            self.row_h = 0
        pos = {"x": self.x, "y": self.y, "w": w, "h": h}
        self.x += w
        self.row_h = max(self.row_h, h)
        return pos

    def row(self, title):
        if self.x:
            self.y += self.row_h
        self.x, self.row_h = 0, 0
        self.panels.append({
            "type": "row", "title": title, "collapsed": False, "id": self.next_id,
            "gridPos": {"x": 0, "y": self.y, "w": 24, "h": 1}, "panels": [],
        })
        self.next_id += 1
        self.y += 1

    def add(self, panel, w, h):
        panel["id"] = self.next_id
        self.next_id += 1
        panel["gridPos"] = self._place(w, h)
        self.panels.append(panel)


def target(expr, legend="", ds=PROM, instant=False, fmt=None, ref="A"):
    t = {"datasource": ds, "expr": expr, "refId": ref}
    if ds is PROM:
        t["legendFormat"] = legend or "__auto"
        if instant:
            t["instant"], t["range"] = True, False
        if fmt:
            t["format"] = fmt
    else:
        t["queryType"] = "range"
        if legend:
            t["legendFormat"] = legend
    return t


def thresholds(*steps):
    """steps: (giá trị hoặc None, màu)"""
    return {"mode": "absolute", "steps": [{"value": v, "color": c} for v, c in steps]}


def stat(title, targets, unit="short", th=None, mappings=None, no_value=None, desc=None,
         color_mode="background", decimals=None, text_mode="auto"):
    defaults = {"unit": unit, "thresholds": th or thresholds((None, "green")),
                "color": {"mode": "thresholds"}, "mappings": mappings or []}
    if no_value is not None:
        defaults["noValue"] = no_value
    if decimals is not None:
        defaults["decimals"] = decimals
    p = {"type": "stat", "title": title, "datasource": PROM, "targets": targets,
         "fieldConfig": {"defaults": defaults, "overrides": []},
         "options": {"reduceOptions": {"calcs": ["lastNotNull"], "fields": "", "values": False},
                     "colorMode": color_mode, "graphMode": "none", "textMode": text_mode,
                     "justifyMode": "auto", "orientation": "auto", "wideLayout": True,
                     "showPercentChange": False}}
    if desc:
        p["description"] = desc
    return p


def ts(title, targets, unit="short", desc=None, stack=False, bars=False, th=None, minv=None,
       maxv=None, ds=PROM, legend_calcs=None, interval=None):
    custom = {"drawStyle": "bars" if bars else "line", "lineWidth": 1,
              "fillOpacity": 80 if bars else 10, "showPoints": "never", "spanNulls": False,
              "stacking": {"mode": "normal" if stack else "none", "group": "A"},
              "axisSoftMin": 0}
    if th:
        custom["thresholdsStyle"] = {"mode": "line+area"}
    defaults = {"unit": unit, "custom": custom, "color": {"mode": "palette-classic"},
                "thresholds": th or thresholds((None, "green"))}
    if minv is not None:
        defaults["min"] = minv
    if maxv is not None:
        defaults["max"] = maxv
    p = {"type": "timeseries", "title": title, "datasource": ds, "targets": targets,
         "fieldConfig": {"defaults": defaults, "overrides": []},
         "options": {"legend": {"displayMode": "table" if legend_calcs else "list",
                                "placement": "bottom", "calcs": legend_calcs or []},
                     "tooltip": {"mode": "multi", "sort": "desc"}}}
    if desc:
        p["description"] = desc
    if interval:
        p["interval"] = interval
    return p


def table(title, targets, unit="short", desc=None, no_value=None, rename=None, hide=None,
          sort_by=None):
    defaults = {"unit": unit, "custom": {"align": "auto", "cellOptions": {"type": "auto"}},
                "thresholds": thresholds((None, "green"))}
    if no_value is not None:
        defaults["noValue"] = no_value
    excl = {"Time": True}
    for h in hide or []:
        excl[h] = True
    p = {"type": "table", "title": title, "datasource": PROM, "targets": targets,
         "fieldConfig": {"defaults": defaults, "overrides": []},
         "options": {"showHeader": True, "cellHeight": "sm",
                     "sortBy": [{"displayName": sort_by, "desc": True}] if sort_by else []},
         "transformations": [{"id": "organize", "options": {
             "excludeByName": excl, "renameByName": rename or {}}}]}
    if desc:
        p["description"] = desc
    return p


def bargauge(title, targets, unit="short", desc=None, no_value=None, th=None):
    defaults = {"unit": unit, "thresholds": th or thresholds((None, "blue")),
                "color": {"mode": "thresholds"}, "min": 0}
    if no_value is not None:
        defaults["noValue"] = no_value
    p = {"type": "bargauge", "title": title, "datasource": PROM, "targets": targets,
         "fieldConfig": {"defaults": defaults, "overrides": []},
         "options": {"orientation": "horizontal", "displayMode": "basic", "showUnfilled": True,
                     "valueMode": "color", "namePlacement": "auto", "sizing": "auto",
                     "reduceOptions": {"calcs": ["lastNotNull"], "fields": "", "values": False}}}
    if desc:
        p["description"] = desc
    return p


def dashboard(uid, title, panels, desc, time_from="now-6h", tags=None):
    return {
        "uid": uid, "title": title, "description": desc, "tags": tags or ["d-tech"],
        "timezone": "Asia/Tokyo", "editable": False, "graphTooltip": 1,
        "refresh": "1m", "schemaVersion": 41, "version": 1,
        "time": {"from": time_from, "to": "now"},
        "timepicker": {"refresh_intervals": ["30s", "1m", "5m", "15m", "1h"]},
        "templating": {"list": []}, "annotations": {"list": []},
        "links": [{"type": "dashboards", "tags": ["d-tech"], "asDropdown": False,
                   "title": "Dashboard D-Tech", "includeVars": False, "keepTime": True}],
        "panels": panels,
    }


UPDOWN = [{"type": "value", "options": {
    "0": {"text": "DOWN", "color": "red", "index": 0},
    "1": {"text": "UP", "color": "green", "index": 1}}}]


def overview():
    L = Layout()
    L.row("Tình trạng")
    L.add(stat("Website", [target("probe_success", "{{site}}")], mappings=UPDOWN,
               th=thresholds((None, "red"), (1, "green")),
               desc="Probe HTTP từ blackbox mỗi 30s. api-internal đi thẳng vào container (bỏ qua nginx): "
                    "api DOWN mà api-internal UP thì lỗi nằm ở nginx/DNS."), 12, 4)
    L.add(stat("Cảnh báo đang bật", [target('count(ALERTS{alertstate="firing"}) or vector(0)')],
               th=thresholds((None, "green"), (1, "red"))), 6, 4)
    L.add(stat("Backup gần nhất", [target(
        "time() - dcs_backup_last_success_timestamp_seconds")], unit="dtdurations",
        th=thresholds((None, "green"), (26 * 3600, "red")), no_value="Chưa báo",
        desc="Thời gian từ lần backup pg_dump thành công gần nhất (backup-dcs.sh ghi metric). "
             "Quá 26 giờ là cron hỏng."), 6, 4)
    L.add(table("Cảnh báo đang bật", [target('ALERTS{alertstate="firing"}', instant=True,
                                              fmt="table")],
                no_value="Không có cảnh báo nào",
                hide=["__name__", "alertstate", "Value", "job"],
                rename={"alertname": "Cảnh báo", "severity": "Mức", "instance": "Đối tượng"}),
          24, 5)

    L.row("API backend")
    L.add(ts("Request / giây theo mã trạng thái", [target(
        f'sum by (code) (label_replace(rate(http_request_duration_seconds_count{{{APP}}}[$__rate_interval]), '
        f'"code", "${{1}}xx", "status_code", "(.).*"))', "{{code}}")], unit="reqps", stack=True),
        12, 8)
    L.add(ts("Tỉ lệ lỗi 5xx", [target(
        f'(sum(rate(http_request_duration_seconds_count{{{APP}, status_code=~"5.."}}[$__rate_interval])) or vector(0)) '
        f'/ sum(rate(http_request_duration_seconds_count{{{APP}}}[$__rate_interval]))', "5xx")],
        unit="percentunit", minv=0, th=thresholds((None, "transparent"), (0.02, "red")),
        desc="Cảnh báo ApiHighErrorRate khi > 2% trong 5 phút (và có lưu lượng)."), 6, 8)
    lat = (f'sum by (le) (rate(http_request_duration_seconds_bucket{{{APP}, route!="unmatched"}}'
           f'[$__rate_interval]))')
    L.add(ts("Độ trễ", [target(f"histogram_quantile({q}, {lat})", f"p{int(q * 100)}", ref=r)
                        for q, r in ((0.5, "A"), (0.95, "B"), (0.99, "C"))],
             unit="s", th=thresholds((None, "transparent"), (1.5, "orange")),
             desc="Không tính request không khớp route nào (bot dò đường, 404). Cảnh báo ApiSlow khi p95 > 1.5s."),
          6, 8)
    L.add(table("Route chậm nhất (p95 trong khoảng thời gian)", [target(
        f'topk(10, histogram_quantile(0.95, sum by (le, method, route) '
        f'(rate(http_request_duration_seconds_bucket{{{APP}, route!="unmatched"}}[$__range]))) >= 0)',
        instant=True, fmt="table")], unit="s", sort_by="p95",
        rename={"method": "Method", "route": "Route", "Value": "p95"}), 12, 9)
    L.add(table("Request lỗi theo route (trong khoảng thời gian)", [target(
        f'topk(15, round(sum by (method, route, status_code) '
        f'(increase(http_request_duration_seconds_count{{{APP}, status_code=~"[45].."}}[$__range])))) > 0',
        instant=True, fmt="table")], sort_by="Số lần", no_value="Không có lỗi",
        rename={"method": "Method", "route": "Route", "status_code": "Mã", "Value": "Số lần"},
        desc="route=unmatched là request không khớp route nào (thường là bot dò đường)."), 12, 9)

    L.row("Bán hàng & tác vụ nền")
    L.add(stat("Đơn mới", [target("round(sum(increase(dcs_orders_placed_total[$__range]))) or vector(0)")],
               color_mode="value", th=thresholds((None, "blue")),
               desc="Số đơn tạo trong khoảng thời gian đang chọn (mọi kênh, kể cả đơn chờ thanh toán). "
                    "Số đếm reset khi backend khởi động lại, nên khoảng dài vẫn đúng nhờ increase()."), 4, 7)
    L.add(ts("Đơn mới theo kênh (mỗi giờ)", [target(
        "sum by (channel) (increase(dcs_orders_placed_total[1h]))", "{{channel}}")],
        bars=True, stack=True, interval="1h"), 10, 7)
    L.add(bargauge("Đơn theo nguồn", [target(
        "round(sum by (source) (increase(dcs_orders_placed_total[$__range])))", "{{source}}",
        instant=True)], no_value="Chưa có đơn"), 10, 7)
    L.add(table("Chuyển trạng thái đơn", [target(
        "round(sum by (from, to) (increase(dcs_order_status_changes_total[$__range]))) > 0",
        instant=True, fmt="table")], sort_by="Số lần", no_value="Chưa có",
        rename={"from": "Từ", "to": "Sang", "Value": "Số lần"}), 8, 8)
    L.add(bargauge("Email (Resend)", [target(
        "round(sum by (outcome) (increase(dcs_mail_sent_total[$__range])))", "{{outcome}}",
        instant=True)], no_value="Chưa gửi mail nào",
        desc="sent = gửi được, failed = Resend báo lỗi, skipped = thiếu cấu hình nên bỏ qua."), 8, 8)
    L.add(bargauge("Hoàn tiền tự động (Stripe)", [target(
        "round(sum by (outcome) (increase(dcs_stripe_refunds_total[$__range])))", "{{outcome}}",
        instant=True)], no_value="Không có",
        th=thresholds((None, "orange")),
        desc="Đơn bị huỷ/hết hàng khi tiền về nên hệ thống tự hoàn. error = hoàn lỗi, xử lý tay trên Stripe."),
          8, 8)

    L.row("API đồng bộ (máy khách dùng API key)")
    KEY = "dcs_api_key_requests_total"
    L.add(stat("Bị chặn vì gọi quá nhanh (429)", [target(
        f'round(sum(increase({KEY}{{status_code="429"}}[$__range]))) or vector(0)')],
        th=thresholds((None, "green"), (1, "orange")),
        desc="Mỗi key tối đa 60 request/phút, vượt thì nhận 429. Có số ở đây = máy khách đang gọi vòng lặp "
             "hoặc gọi dồn dập."), 4, 7)
    L.add(stat("Key sai / thu hồi (401)", [target(
        'round(sum(increase(http_request_duration_seconds_count{job="d-computer-service", '
        'route=~"/api/v1/sync/.*", status_code="401"}[$__range]))) or vector(0)')],
        th=thresholds((None, "green"), (1, "orange")),
        desc="Gọi /sync/* bằng key không hợp lệ, hết hạn hoặc đã thu hồi (key không nhận ra được nên không biết "
             "của máy nào). Thường là máy shop vẫn dùng key đã thu hồi; tăng vọt = có người dò key. Xem thời điểm "
             "trong log: {container=\"d-computer-service\"} | json | req_url=~\"/api/v1/sync/.*\" | res_statusCode=401"),
          4, 7)
    L.add(table("Số lần gọi theo key / đầu API (trong khoảng thời gian)", [target(
        f'round(sum by (key, route, status_code) (increase({KEY}[$__range]))) > 0',
        instant=True, fmt="table")], sort_by="Số lần", no_value="Chưa có máy nào gọi",
        rename={"key": "Key (prefix)", "route": "Đầu API", "status_code": "Mã", "Value": "Số lần"},
        desc="Key là prefix hiển thị ở admin → Cài đặt → Kết nối API."), 16, 7)
    L.add(ts("Request / phút theo key", [target(
        f"sum by (key) (rate({KEY}[$__rate_interval])) * 60", "{{key}}")],
        th=thresholds((None, "transparent"), (60, "red")), minv=0,
        desc="Đường đỏ là giới hạn 60/phút. Máy shop đồng bộ 5 phút/lần nên bình thường chỉ vài request/phút."),
          12, 8)
    L.add(ts("Request / phút theo đầu API", [target(
        f"sum by (route) (rate({KEY}[$__rate_interval])) * 60", "{{route}}")], stack=True, minv=0),
          12, 8)

    L.row("Tiến trình Node.js")
    L.add(ts("Bộ nhớ", [target(f"process_resident_memory_bytes{{{APP}}}", "RSS"),
                        target(f"nodejs_heap_size_used_bytes{{{APP}}}", "Heap đang dùng", ref="B")],
             unit="bytes"), 8, 7)
    L.add(ts("CPU", [target(f"rate(process_cpu_seconds_total{{{APP}}}[$__rate_interval])", "CPU")],
             unit="percentunit", desc="1 = 100% một core."), 8, 7)
    L.add(ts("Event loop lag (p99)", [target(f"nodejs_eventloop_lag_p99_seconds{{{APP}}}", "p99")],
             unit="s", th=thresholds((None, "transparent"), (0.5, "orange")),
             desc="Trễ cao = có tác vụ đồng bộ nặng chặn mọi request."), 8, 7)

    L.row("Log backend")
    L.add(ts("Số dòng log theo level", [target(
        'sum by (level) (count_over_time({container="d-computer-service"}[$__auto]))', "{{level}}",
        ds=LOKI)], ds=LOKI, bars=True, stack=True), 24, 6)
    L.add({"type": "logs", "title": "Lỗi & cảnh báo gần nhất", "datasource": LOKI,
           "description": "Lọc thêm theo request: Explore → {container=\"d-computer-service\"} | reqId=\"...\"",
           "targets": [target('{container="d-computer-service", level=~"error|warn|fatal"}', ds=LOKI)],
           "options": {"showTime": True, "wrapLogMessage": True, "prettifyLogMessage": False,
                       "enableLogDetails": True, "sortOrder": "Descending", "dedupStrategy": "none",
                       "showLabels": False, "showCommonLabels": False}}, 24, 12)
    return dashboard("dtech-overview", "D-Tech · Tổng quan", L.panels,
                     "Website, API, bán hàng và log của d-computer-service")


def infra():
    L = Layout()
    disk = ('1 - node_filesystem_avail_bytes{mountpoint="/", fstype!~"tmpfs|overlay"} '
            '/ node_filesystem_size_bytes{mountpoint="/", fstype!~"tmpfs|overlay"}')
    pct_th = thresholds((None, "green"), (0.75, "orange"), (0.9, "red"))
    L.row("VPS")
    L.add(stat("CPU", [target('1 - avg(rate(node_cpu_seconds_total{mode="idle"}[5m]))')],
               unit="percentunit", th=pct_th, decimals=0), 5, 4)
    L.add(stat("RAM đã dùng", [target(
        "1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes")],
        unit="percentunit", th=pct_th, decimals=0), 5, 4)
    L.add(stat("Disk / đã dùng", [target(disk)], unit="percentunit",
               th=thresholds((None, "green"), (0.75, "orange"), (0.85, "red")), decimals=0), 5, 4)
    L.add(stat("RAM còn trống", [target("node_memory_MemAvailable_bytes")], unit="bytes",
               color_mode="value", th=thresholds((None, "blue"))), 5, 4)
    L.add(stat("Uptime", [target("time() - node_boot_time_seconds")], unit="dtdurations",
               color_mode="value", th=thresholds((None, "blue"))), 4, 4)
    L.add(ts("CPU", [target('1 - avg(rate(node_cpu_seconds_total{mode="idle"}[$__rate_interval]))', "CPU"),
                     target('avg(rate(node_cpu_seconds_total{mode="iowait"}[$__rate_interval]))',
                            "iowait", ref="B")],
             unit="percentunit", minv=0, maxv=1), 8, 7)
    L.add(ts("RAM", [
        target("node_memory_MemTotal_bytes - node_memory_MemAvailable_bytes", "Đã dùng"),
        target("node_memory_MemTotal_bytes", "Tổng", ref="B"),
        target("node_memory_SwapTotal_bytes - node_memory_SwapFree_bytes", "Swap đã dùng", ref="C")],
        unit="bytes"), 8, 7)
    L.add(ts("Mạng", [
        target('sum(rate(node_network_receive_bytes_total{device!~"lo|veth.*|br-.*|docker.*"}[$__rate_interval]))',
               "Vào"),
        target('-sum(rate(node_network_transmit_bytes_total{device!~"lo|veth.*|br-.*|docker.*"}[$__rate_interval]))',
               "Ra", ref="B")], unit="Bps"), 8, 7)

    L.row("Container")
    L.add(ts("RAM theo container", [target(
        'sum by (name) (container_memory_working_set_bytes{name!=""})', "{{name}}")],
        unit="bytes", legend_calcs=["lastNotNull", "max"]), 12, 9)
    L.add(ts("CPU theo container", [target(
        'sum by (name) (rate(container_cpu_usage_seconds_total{name!=""}[$__rate_interval]))', "{{name}}")],
        unit="percentunit", legend_calcs=["mean", "max"]), 12, 9)
    L.add(bargauge("Số lần khởi động lại (trong khoảng thời gian)", [target(
        'sum by (name) (changes(container_start_time_seconds{name!=""}[$__range])) > 0', "{{name}}",
        instant=True)], no_value="Không container nào khởi động lại",
        th=thresholds((None, "orange"))), 24, 5)

    L.row("PostgreSQL (smsf-db)")
    L.add(stat("Trạng thái", [target("pg_up")], mappings=UPDOWN,
               th=thresholds((None, "red"), (1, "green"))), 4, 4)
    L.add(stat("Kết nối", [target("sum(pg_stat_activity_count) / max(pg_settings_max_connections)")],
               unit="percentunit", th=pct_th, decimals=0,
               desc="Tỉ lệ kết nối đang mở / max_connections."), 5, 4)
    L.add(stat("Dung lượng d_computer_service", [target(
        'pg_database_size_bytes{datname="d_computer_service"}')], unit="bytes",
        color_mode="value", th=thresholds((None, "blue"))), 5, 4)
    L.add(stat("Cache hit", [target(
        'sum(rate(pg_stat_database_blks_hit{datname="d_computer_service"}[1h])) / '
        '(sum(rate(pg_stat_database_blks_hit{datname="d_computer_service"}[1h])) + '
        'sum(rate(pg_stat_database_blks_read{datname="d_computer_service"}[1h]))) >= 0')],
        unit="percentunit", decimals=1, no_value="Chưa có lượt đọc",
        th=thresholds((None, "red"), (0.9, "orange"), (0.98, "green")),
        desc="Tỉ lệ đọc từ RAM trong 1 giờ. Dưới 90% kéo dài là DB thiếu bộ nhớ."), 5, 4)
    L.add(stat("Deadlock (khoảng thời gian)", [target(
        'sum(increase(pg_stat_database_deadlocks{datname="d_computer_service"}[$__range])) or vector(0)')],
        decimals=0, th=thresholds((None, "green"), (1, "orange"))), 5, 4)
    L.add(ts("Giao dịch / giây", [
        target('sum(rate(pg_stat_database_xact_commit{datname="d_computer_service"}[$__rate_interval]))', "commit"),
        target('sum(rate(pg_stat_database_xact_rollback{datname="d_computer_service"}[$__rate_interval]))',
               "rollback", ref="B")], unit="ops"), 12, 7)
    L.add(ts("Kết nối theo trạng thái", [target(
        'sum by (state) (pg_stat_activity_count{datname="d_computer_service", state=~"active|idle|idle in transaction.*"})', "{{state}}")],
        stack=True), 12, 7)

    L.row("Redis")
    L.add(stat("Trạng thái", [target("redis_up")], mappings=UPDOWN,
               th=thresholds((None, "red"), (1, "green"))), 4, 4)
    L.add(stat("Bộ nhớ", [target("redis_memory_used_bytes")], unit="bytes", color_mode="value",
               th=thresholds((None, "blue"))), 5, 4)
    L.add(stat("Số key", [target("sum(redis_db_keys)")], color_mode="value",
               th=thresholds((None, "blue"))), 5, 4)
    L.add(stat("Client", [target("redis_connected_clients")], color_mode="value",
               th=thresholds((None, "blue"))), 5, 4)
    L.add(stat("Hit ratio (1h)", [target(
        "sum(rate(redis_keyspace_hits_total[1h])) / (sum(rate(redis_keyspace_hits_total[1h])) + "
        "sum(rate(redis_keyspace_misses_total[1h]))) >= 0")], unit="percentunit", decimals=0,
        no_value="Chưa có lượt đọc",
        color_mode="value", th=thresholds((None, "blue"))), 5, 4)
    L.add(ts("Lệnh / giây", [target("sum(rate(redis_commands_processed_total[$__rate_interval]))", "lệnh")],
             unit="ops"), 12, 7)
    L.add(ts("Bộ nhớ", [target("redis_memory_used_bytes", "đã dùng")], unit="bytes"), 12, 7)

    L.row("Probe website")
    L.add(ts("Thời gian phản hồi", [target("probe_duration_seconds", "{{site}}")], unit="s",
             th=thresholds((None, "transparent"), (3, "orange")),
             desc="Tính cả DNS, TLS và tải trang. Cảnh báo SiteSlow khi > 3s."), 16, 7)
    L.add(table("Mã HTTP gần nhất", [target("probe_http_status_code", instant=True, fmt="table")],
                hide=["__name__", "job"], rename={"instance": "URL", "site": "Site", "Value": "Mã"}),
          8, 7)
    return dashboard("dtech-infra", "D-Tech · Hạ tầng", L.panels,
                     "VPS, container, PostgreSQL, Redis và probe website")


if __name__ == "__main__":
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent / "dashboards"
    for d, name in ((overview(), "overview.json"), (infra(), "infra.json")):
        (out / name).write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
        print(name, len(d["panels"]), "panels")
