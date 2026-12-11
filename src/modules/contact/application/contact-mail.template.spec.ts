import { buildContactMail } from './contact-mail.template';

const base = {
    name: '山田 太郎',
    email: 'taro@example.com',
    subject: '商品について',
    message: '在庫はありますか？\n2行目',
};

describe('buildContactMail', () => {
    it('khách vãng lai: không có đơn, ghi rõ là khách vãng lai', () => {
        const mail = buildContactMail(base);

        expect(mail.subject).toBe('[Liên hệ] 商品について');
        expect(mail.text).toContain('Tài khoản: Khách vãng lai');
        expect(mail.text).toContain('Điện thoại: —');
        expect(mail.text).not.toContain('Đơn hàng');
    });

    it('khách đăng nhập chọn đơn: mã đơn lên tiêu đề, kèm link admin', () => {
        const mail = buildContactMail({
            ...base,
            phone: '090-1234-5678',
            account: { username: 'taro' },
            order: { code: 'DC-0001', adminUrl: 'https://admin.example.com/orders/1' },
        });

        expect(mail.subject).toBe('[Liên hệ] 商品について — DC-0001');
        expect(mail.text).toContain('Tài khoản: taro');
        expect(mail.text).toContain('Đơn hàng: DC-0001');
        expect(mail.html).toContain('href="https://admin.example.com/orders/1"');
    });

    it('escape mọi nội dung khách nhập trong bản HTML', () => {
        const mail = buildContactMail({
            ...base,
            name: '<b>x</b>',
            subject: '<script>alert(1)</script>',
            message: '<img src=x onerror=alert(1)>',
        });

        expect(mail.html).not.toContain('<script>');
        expect(mail.html).not.toContain('<img');
        expect(mail.html).not.toContain('<b>x</b>');
        expect(mail.html).toContain('&lt;script&gt;');
    });
});
