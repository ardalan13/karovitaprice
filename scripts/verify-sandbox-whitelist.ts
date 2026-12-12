/**
 * تست اعتبارسنجی: سندباکس فقط برای شماره‌های مجاز + خرید مستقیم (ماژول/تمدید) در حالت سندباکس
 * اجرا: npx tsx scripts/verify-sandbox-whitelist.ts
 */
import { db } from '../server/db';
import express from 'express';
import http from 'http';
import jwt from 'jsonwebtoken';
import apiRoutes from '../server/routes';

const JWT_SECRET = process.env.APP_KEY || 'secret_key_owj_abri_123';

const WHITELISTED = '09352913139';
const STRANGER = '09120000009';

async function runTests() {
  console.log('=== تست سندباکس: لیست سفید شماره‌ها + خرید مستقیم ===\n');

  const app = express();
  app.use(express.json());
  app.use('/api', apiRoutes);
  const server = http.createServer(app);
  await new Promise<void>(r => server.listen(0, r));
  const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;

  let passed = 0;
  let failed = 0;
  function check(desc: string, cond: boolean, extra?: any) {
    if (cond) { console.log(`  PASS  ${desc}`); passed++; }
    else { console.error(`  FAIL  ${desc}`, extra ?? ''); failed++; }
  }

  async function req(method: string, path: string, token?: string, body?: any) {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'manual',
    });
    let data: any = null;
    try { data = await res.json(); } catch { /* html or empty */ }
    return { status: res.status, data };
  }

  const originalConfig = { ...db.gatewaySettings.zibal };

  try {
    // آماده‌سازی کاربران
    const admin = db.users.find(u => u.role === 'admin') || db.createUser('09120000001', 'admin');
    admin.role = 'admin';
    const allowedUser = db.users.find(u => u.mobile === WHITELISTED) || db.createUser(WHITELISTED, 'user');
    const strangerUser = db.users.find(u => u.mobile === STRANGER) || db.createUser(STRANGER, 'user');
    for (const u of [allowedUser, strangerUser]) {
      u.role = 'user';
      u.onboarding_step = 3;
      // پاک‌سازی پیش‌فاکتورهای باز تست‌های قبلی
      for (const o of db.orders) {
        if (o.user_id === u.id && o.status === 'pending') o.status = 'cancelled';
      }
    }
    db.save();

    const adminToken = jwt.sign({ sub: admin.id }, JWT_SECRET, { expiresIn: '1h' });
    const allowedToken = jwt.sign({ sub: allowedUser.id }, JWT_SECRET, { expiresIn: '1h' });
    const strangerToken = jwt.sign({ sub: strangerUser.id }, JWT_SECRET, { expiresIn: '1h' });

    // 1. ذخیره لیست سفید از پنل ادمین (با نرمال‌سازی و حذف تکراری)
    console.log('1. ذخیره تنظیمات سندباکس و لیست سفید از پنل ادمین:');
    const rPut = await req('PUT', '/api/admin/gateways/settings', adminToken, {
      zibal: {
        merchant: originalConfig.merchant,
        sandbox: true,
        enabled: true,
        sandbox_whitelist: ['۰۹۳۵۲۹۱۳۱۳۹', '+989128066062', '0933 994 5047', '0912-111-2233', 'invalid', '09121112233'],
      },
    });
    check('ذخیره تنظیمات موفق بود (۲۰۰)', rPut.status === 200, rPut);
    check('سندباکس روشن شد', db.gatewaySettings.zibal.sandbox === true);
    const savedList = db.gatewaySettings.zibal.sandbox_whitelist || [];
    check('شماره‌ها نرمال‌سازی شدند (۰۹... و +۹۸... و فاصله‌دار)', savedList.includes('09352913139') && savedList.includes('09128066062') && savedList.includes('09339945047'), savedList);
    check('شماره نامعتبر حذف شد', !savedList.includes('invalid'));
    check('شماره تکراری حذف شد', savedList.filter((m: string) => m === '09121112233').length === 1, savedList);

    // 2. تنظیمات ادمین لیست سفید را برمی‌گرداند
    const rSettings = await req('GET', '/api/admin/gateways/settings', adminToken);
    check('GET تنظیمات ادمین لیست سفید را برمی‌گرداند', Array.isArray(rSettings.data?.data?.zibal?.sandbox_whitelist) && rSettings.data.data.zibal.sandbox_whitelist.length >= 3, rSettings.data?.data?.zibal);

    // 3. gateway-info برای کاربر مجاز و غیرمجاز
    console.log('\n2. وضعیت دسترسی هر کاربر (/api/payments/gateway-info):');
    const infoAllowed = await req('GET', '/api/payments/gateway-info', allowedToken);
    check('کاربر مجاز: sandbox_allowed = true', infoAllowed.data?.data?.sandbox_allowed === true, infoAllowed.data?.data);
    const infoStranger = await req('GET', '/api/payments/gateway-info', strangerToken);
    check('کاربر غیرمجاز: sandbox_allowed = false', infoStranger.data?.data?.sandbox_allowed === false, infoStranger.data?.data);
    check('کاربر غیرمجاز: sandbox روشن گزارش می‌شود', infoStranger.data?.data?.sandbox === true);

    // 4. خرید مستقیم توسط کاربر مجاز → باید به شبیه‌ساز برود (نه درگاه واقعی)
    console.log('\n3. خرید مستقیم (ماژول/تمدید) در حالت سندباکس:');
    const baseUsers = db.configuratorSettings?.base_user_limit || 1;
    const payload = {
      selected_module_ids: [],
      user_count: baseUsers + 1,
      billing_period: 'yearly',
    };
    const rBuyAllowed = await req('POST', '/api/orders', allowedToken, payload);
    check('سفارش کاربر مجاز ثبت شد (۲۰۱)', rBuyAllowed.status === 201, rBuyAllowed);
    const buyData = rBuyAllowed.data?.data || rBuyAllowed.data;
    check('پاسخ is_sandbox = true است', buyData?.is_sandbox === true || rBuyAllowed.data?.is_sandbox === true, rBuyAllowed.data);
    const payUrl = String(buyData?.payment_url || '');
    check('لینک پرداخت به شبیه‌ساز اشاره می‌کند (نه gateway.zibal.ir)', payUrl.startsWith('/api/payment/simulate/'), payUrl);
    const orderId = Number(buyData?.order_id || 0);
    check('شناسه سفارش برگشت داده شد', orderId > 0, buyData);
    const simTx = db.transactions.filter(t => t.order_id === orderId).pop();
    check('تراکنش با پیشوند sim- ساخته شد', String(simTx?.authority || '').startsWith('sim-'), simTx?.authority);
    check('هیچ تراکنش ساختگی sandbox- ثبت نشد', !db.transactions.some(t => t.order_id === orderId && String(t.authority).startsWith('sandbox-')));

    // 5. صفحه شبیه‌ساز قابل دسترسی است
    const simPage = await fetch(`${baseUrl}${payUrl}`);
    check('صفحه شبیه‌ساز پرداخت رندر شد (۲۰۰)', simPage.status === 200, simPage.status);
    const simHtml = await simPage.text();
    check('صفحه شبیه‌ساز محتوای درست دارد', simHtml.includes('شبیه‌ساز') || simHtml.includes('آزمایشی'));

    // 6. کال‌بک موفق → سفارش باید paid شود و تراکنش successful (رفع پندینگ)
    console.log('\n4. تکمیل پرداخت شبیه‌سازی‌شده و رفع پندینگ:');
    const cb = await fetch(`${baseUrl}/api/payments/zibal/callback?trackId=${encodeURIComponent(String(simTx?.authority))}&success=1&orderId=${orderId}`, { redirect: 'manual' });
    check('کال‌بک ریدایرکت می‌شود (۳۰۲)', cb.status === 302, cb.status);
    const orderAfter = db.orders.find(o => o.id === orderId);
    const txAfter = db.transactions.find(t => t.authority === String(simTx?.authority));
    check('وضعیت سفارش paid شد', orderAfter?.status === 'paid', orderAfter?.status);
    check('وضعیت تراکنش successful شد', txAfter?.status === 'successful', txAfter?.status);
    check('کد رهگیری شاپارک ثبت شد', Boolean(txAfter?.reference_id), txAfter?.reference_id);

    // 7. خرید مستقیم توسط کاربر غیرمجاز → ۴۰۳ با کد مشخص
    console.log('\n5. مسدودسازی کاربر غیرمجاز در حالت سندباکس:');
    const rBuyStranger = await req('POST', '/api/orders', strangerToken, payload);
    check('کاربر غیرمجاز ۴۰۳ می‌گیرد', rBuyStranger.status === 403, rBuyStranger);
    check('کد خطا SANDBOX_RESTRICTED است', rBuyStranger.data?.code === 'SANDBOX_RESTRICTED', rBuyStranger.data);
    check('سفارش جدیدی برای کاربر غیرمجاز ساخته نشد', !db.orders.some(o => o.user_id === strangerUser.id && o.status === 'pending'));

    // پاک‌سازی پیش‌فاکتورهای باز برای مراحل بعد
    for (const o of db.orders) {
      if (o.user_id === strangerUser.id && o.status === 'pending') o.status = 'cancelled';
    }
    db.save();

    // 8. حالت سندباکس خاموش + بدون مرچنت → خطای شفاف، نه تراکنش پندینگ ساختگی
    console.log('\n6. سندباکس خاموش و مرچنت تنظیم‌نشده:');
    db.gatewaySettings.zibal.sandbox = false;
    db.gatewaySettings.zibal.merchant = '';
    db.save();
    const rBuyLive = await req('POST', '/api/orders', strangerToken, payload);
    check('خطای ۴۰۰ با کد MERCHANT_NOT_CONFIGURED', rBuyLive.status === 400 && rBuyLive.data?.code === 'MERCHANT_NOT_CONFIGURED', rBuyLive.data);
    const strangerOrders = db.orders.filter(o => o.user_id === strangerUser.id);
    const lastStrangerOrder = strangerOrders[strangerOrders.length - 1];
    const staleBadTx = db.transactions.filter(t => t.order_id === lastStrangerOrder?.id && (String(t.authority).startsWith('sandbox-') || String(t.authority).startsWith('live-')));
    check('هیچ تراکنش ساختگی sandbox-/live- ثبت نشد', staleBadTx.length === 0, staleBadTx.map(t => t.authority));

    // 9. سندباکس روشن + کاربر غیرمجاز روی پیش‌فاکتور موجود → ۴۰۳
    db.gatewaySettings.zibal.sandbox = true;
    db.gatewaySettings.zibal.merchant = originalConfig.merchant;
    db.save();
    const rPayStranger = await req('POST', `/api/orders/${lastStrangerOrder?.id}/pay`, strangerToken, { mode: 'sandbox' });
    check('پرداخت پیش‌فاکتور توسط کاربر غیرمجاز ۴۰۳ می‌گیرد', rPayStranger.status === 403 && rPayStranger.data?.code === 'SANDBOX_RESTRICTED', rPayStranger.data);

    // 10. همان پیش‌فاکتور توسط کاربر مجاز (اگر مالک باشد) — کنترل دسترسی مالکیت
    const rPayNotOwner = await req('POST', `/api/orders/${lastStrangerOrder?.id}/pay`, allowedToken, {});
    check('کاربر دیگر به پیش‌فاکتور شخص دیگر دسترسی ندارد (۴۰۴)', rPayNotOwner.status === 404, rPayNotOwner.data);

  } finally {
    // بازگردانی تنظیمات اصلی
    db.gatewaySettings.zibal = { ...originalConfig } as any;
    db.save();
    server.close();
  }

  console.log(`\n======================================================`);
  console.log(`نتیجه نهایی: ${passed} موفق | ${failed} ناموفق`);
  console.log(`======================================================\n`);
  if (failed > 0) process.exit(1);
}

runTests().catch(err => {
  console.error('خطای تست:', err);
  process.exit(1);
});