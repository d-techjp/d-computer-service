import { escapeHtml, type MailContent } from '../../mail/templates/order-mail.templates';

export interface ContactMailInput {
    name: string;
    email: string;
    phone?: string;
    subject: string;
    message: string;
    /** Có khi khách đã đăng nhập */
    account?: { username: string };
    /** Có khi khách chọn một đơn hàng của mình */
    order?: { code: string; adminUrl: string | null };
}

/**
 * Email báo cửa hàng có tin nhắn từ form Liên hệ — tiếng Việt như mọi mail nội bộ.
 * Mọi giá trị khách nhập đều đi qua `escapeHtml`: đây là nội dung do người lạ gõ,
 * và nó được hiển thị trong hộp thư của nhân viên.
 */
export function buildContactMail(input: ContactMailInput): MailContent {
    const rows: Array<[string, string]> = [
        ['Họ tên', input.name],
        ['Email', input.email],
        ['Điện thoại', input.phone || '—'],
        ['Tài khoản', input.account ? input.account.username : 'Khách vãng lai'],
    ];
    if (input.order) rows.push(['Đơn hàng', input.order.code]);

    const rowsHtml = rows
        .map(
            ([key, value]) => `<tr>
            <td width="104" style="width:104px;padding:6px 0;color:#7a8190;vertical-align:top;font-size:13px">${escapeHtml(key)}</td>
            <td style="padding:6px 0;color:#1f2430;font-weight:600;vertical-align:top;word-break:break-word">${escapeHtml(value)}</td>
        </tr>`,
        )
        .join('');
    const orderLink = input.order?.adminUrl
        ? `<p style="margin:16px 0 0"><a href="${escapeHtml(input.order.adminUrl)}" style="color:#397dbb;font-weight:600">Mở đơn ${escapeHtml(input.order.code)} trong trang quản trị</a></p>`
        : '';

    return {
        subject: `[Liên hệ] ${input.subject}${input.order ? ` — ${input.order.code}` : ''}`,
        html: `<!doctype html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px 12px;background:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Hiragino Sans','Segoe UI',Meiryo,Arial,sans-serif">
    <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:8px;padding:24px">
        <h1 style="font-size:18px;line-height:1.4;margin:0 0 16px;color:#1f2430">${escapeHtml(input.subject)}</h1>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;line-height:1.5;table-layout:fixed">${rowsHtml}</table>
        <div style="margin:16px 0 0;padding:14px 16px;background:#f7f9fc;border-radius:6px;font-size:14px;line-height:1.7;color:#3a4150;white-space:pre-wrap;word-break:break-word">${escapeHtml(input.message)}</div>
        ${orderLink}
        <p style="margin:16px 0 0;font-size:12px;color:#7a8190">Bấm "Trả lời" để gửi thư thẳng tới khách (${escapeHtml(input.email)}).</p>
    </div>
</body>
</html>`,
        text: [
            input.subject,
            '',
            ...rows.map(([key, value]) => `${key}: ${value}`),
            '',
            input.message,
            input.order?.adminUrl ? `\nMở đơn: ${input.order.adminUrl}` : '',
        ].join('\n'),
    };
}
