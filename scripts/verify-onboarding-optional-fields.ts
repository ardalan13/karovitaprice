/**
 * تست اعتبارسنجی ورود اولیه (Onboarding):
 *  - صفحه شرکت: فقط «حوزه فعالیت (صنف تخصصی)» اجباری است
 *  - صفحه کاربر: رمز عبور پنل ERP و تکرار آن کامل حذف شده‌اند
 * اجرا: npx tsx scripts/verify-onboarding-optional-fields.ts
 */
import { db } from '../server/db';
import express from 'express';
import http from 'http';
import jwt from 'jsonwebtoken';
import apiRoutes from '../server/routes';

const JWT_SECRET = process.env.APP_KEY || 'secret_key_owj_abri_123';
const TEST_MOBILE = '09120000077';

async function runTests() {
  console.log('=== تست ورود اولیه: فیلدهای اجباری و اختیاری ===\n');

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
    try { data = await res.json(); } catch { /* empty */ }
    return { status: res.status, data };
  }

  try {
    const user = db.users.find(u => u.mobile === TEST_MOBILE) || db.createUser(TEST_MOBILE, 'user');
    user.role = 'user';
    user.onboarding_step = 1;
    user.onboarding_completed_at = undefined as any;
    user.first_name = '';
    user.last_name = '';
    user.job_title = '';
    db.save();

    const token = jwt.sign({ sub: user.id }, JWT_SECRET, { expiresIn: '1h' });

    console.log('1. صفحه کاربر (onboarding/user) بدون رمز عبور پنل ERP:');
    const rUser = await req('POST', '/api/onboarding/user', token, {
      first_name: 'پوریا',
      last_name: 'داودی',
      email: 'pouya.onboard@karovita.ir',
    });
    check('ثبت اطلاعات کاربری بدون رمز عبور موفق است (۲۰۰)', rUser.status === 200, rUser);
    check('نام و نام خانوادگی ذخیره شد', user.first_name === 'پوریا' && user.last_name === 'داودی');
    check('گام onboarding به ۲ رسید', Number(user.onboarding_step) >= 2, user.onboarding_step);
    check('هیچ رمز ERP جدیدی ثبت نشد (فیلد حذف شده)', !db.getCompanyByUserId(user.id)?.erp_admin_password_enc);

    const rShortPwd = await req('POST', '/api/onboarding/user', token, {
      first_name: 'پوریا', last_name: 'داودی', email: 'pouya.onboard@karovita.ir', password: '123',
    });
    check('رمز عبور کوتاه در صورت ارسال کلاینت همچنان ۴۲۲ می‌گیرد', rShortPwd.status === 422, rShortPwd.data);

    const rBadEmail = await req('POST', '/api/onboarding/user', token, {
      first_name: 'پوریا', last_name: 'داودی', email: 'not-an-email',
    });
    check('ایمیل نامعتبر همچنان ۴۲۲ می‌گیرد', rBadEmail.status === 422, rBadEmail.data);

    console.log('\n2. صفحه شرکت (onboarding/company):');
    const rOnlyIndustry = await req('POST', '/api/onboarding/company', token, { industry: 'تولیدی و صنعتی' });
    check('ثبت با فقط حوزه فعالیت موفق است (۲۰۰)', rOnlyIndustry.status === 200, rOnlyIndustry.data);
    check('گام onboarding به ۳ رسید', Number(user.onboarding_step) === 3, user.onboarding_step);
    check('onboarding_completed_at ثبت شد', Boolean(user.onboarding_completed_at));
    const companyAfter = db.getCompanyByUserId(user.id);
    check('حوزه فعالیت ذخیره شد', companyAfter?.industry === 'تولیدی و صنعتی', companyAfter?.industry);
    check('نام شرکت خالی (اختیاری) خطا نداد', companyAfter?.name === '', JSON.stringify(companyAfter?.name));
    check('تعداد کارکنان پیش‌فرض صفر شد (اختیاری)', companyAfter?.employee_count === 0, companyAfter?.employee_count);

    const rNoIndustry = await req('POST', '/api/onboarding/company', token, {
      name: 'شرکت آزمون', employee_count: '15', job_title: 'مدیرعامل',
    });
    check('نبود حوزه فعالیت ۴۲۲ می‌گیرد', rNoIndustry.status === 422, rNoIndustry.data);
    check('پیام خطا مربوط به حوزه فعالیت است', String(rNoIndustry.data?.message || '').includes('حوزه فعالیت'), rNoIndustry.data);

    const rFull = await req('POST', '/api/onboarding/company', token, {
      name: 'شرکت آزمون', industry: 'بازرگانی و پخش', employee_count: '15', job_title: 'مدیرعامل',
    });
    check('ثبت کامل همه فیلدها موفق است (۲۰۰)', rFull.status === 200, rFull.data);
    const companyFull = db.getCompanyByUserId(user.id);
    check('نام شرکت ذخیره شد', companyFull?.name === 'شرکت آزمون', companyFull?.name);
    check('تعداد کارکنان ذخیره شد', companyFull?.employee_count === 15, companyFull?.employee_count);
    check('سمت کاربر ذخیره شد', user.job_title === 'مدیرعامل', user.job_title);

    const rPartial = await req('POST', '/api/onboarding/company', token, { industry: 'خدماتی' });
    check('ثبت مجدد فقط با حوزه فعالیت موفق است (۲۰۰)', rPartial.status === 200, rPartial.data);
    check('سمت قبلی کاربر پاک نشد', user.job_title === 'مدیرعامل', user.job_title);
  } catch (err: any) {
    console.error('EXCEPTION:', err?.message || err);
    failed++;
  } finally {
    server.close();
    console.log(`\n======================================================`);
    console.log(`نتیجه نهایی: ${passed} موفق | ${failed} ناموفق`);
    console.log(`======================================================`);
    process.exit(failed > 0 ? 1 : 0);
  }
}

runTests();
