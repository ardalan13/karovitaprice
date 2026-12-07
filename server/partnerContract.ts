import crypto from 'crypto';
import { db, User, Company } from './db';
import { OFFICIAL_SELLER_INFO } from './taxInvoiceService';

/**
 * قرارداد همکاری در فروش و نمایندگی کارویتا
 * ------------------------------------------------------------------
 * متن قرارداد در سمت سرور نگهداری می‌شود تا:
 *  ۱) کاربر نتواند متن را دست‌کاری کند (متن و هش آن در سرور تولید می‌شود).
 *  ۲) در لحظه‌ی پذیرش، یک «اسنپ‌شات» کامل از طرف دوم (اطلاعات ثبت‌نام کاربر)
 *     + نسخه‌ی متن + هش محتوا ذخیره شود و به عنوان سند پذیرش باقی بماند.
 *  ۳) تغییر نسخه‌ی قرارداد در آینده، پذیرش مجدد را اجباری کند.
 */

/** نسخه‌ی جاری متن قرارداد — با هر تغییر معنایی در بندها یک واحد افزایش یابد */
export const PARTNER_CONTRACT_VERSION = '1.0';

/** مدت اعتبار تعلق پورسانت (ماه) — مطابق بند ۳ */
export const COMMISSION_WINDOW_MONTHS = 12;

/** مدت انتظار پورسانت پیش از قابل‌تسویه شدن (روز) — مطابق بند ۳ */
export const COMMISSION_HOLD_DAYS = 14;

export interface ContractClause {
  id: string;
  title: string;
  body: string;
}

export interface ContractPartyTwo {
  full_name: string;
  national_code: string | null;
  mobile: string;
  email: string | null;
  job_title: string | null;
  company_name: string | null;
  city: string | null;
  address: string | null;
  account_created_at: string | null;
}

export interface PartnerContractData {
  version: string;
  title: string;
  subtitle: string;
  party_one: {
    company_name: string;
    national_id: string;
    registration_number: string;
    address: string;
    phone: string;
    website: string;
  };
  party_two: ContractPartyTwo;
  defaults: {
    commission_rate: number;
    commission_window_months: number;
    hold_days: number;
    min_payout_amount: number;
  };
  clauses: ContractClause[];
  content_hash: string;
}

const faNum = (n: number | string) => Number(n || 0).toLocaleString('fa-IR');

/** ساخت بندهای قرارداد با اعداد واقعی سیستم (نرخ، حداقل تسویه و ...) */
function buildClauses(params: { commissionRate: number; minPayout: number }): ContractClause[] {
  const rate = faNum(params.commissionRate);
  return [
    {
      id: '1',
      title: 'موضوع قرارداد',
      body:
        'معرفی پلتفرم کارویتا (سامانه یکپارچه مدیریت کسب‌وکار، CRM، اتوماسیون فروش و خدمات پس از فروش) به اشخاص حقیقی و حقوقی، از طریق لینک یا کد معرف اختصاصی نماینده، و دریافت سهم از خریدهای واقعی کاربران معرفی‌شده.',
    },
    {
      id: '2',
      title: 'مدت قرارداد',
      body:
        'این قرارداد از تاریخ پذیرش در پنل، به مدت یک سال اعتبار دارد. تمدید قرارداد با پذیرش دوباره‌ی متن توسط نماینده در پنل انجام می‌شود. پس از پایان یا فسخ قرارداد، پورسانتی برای خریدهای جدید تعلق نمی‌گیرد؛ اما مانده‌ی قابل‌برداشتِ متعلق به دوران اعتبار قرارداد همچنان قابل تسویه است.',
    },
    {
      id: '3',
      title: 'پورسانت',
      body:
        `سهم نماینده، درصدی از مبلغ خالص پرداختیِ کاربر معرفی‌شده از درگاه پرداخت (بدون مالیات بر ارزش افزوده و پس از اعمال تخفیف) است و مطابق جدول نرخ‌ها و رتبه‌ی بازاریاب در پنل اعلام می‌شود. نرخ پایه در زمان پذیرش این قرارداد ${rate}٪ است. ` +
        `پورسانت فقط تا ${COMMISSION_WINDOW_MONTHS} ماه از تاریخ ثبت‌نام هر کاربر معرفی‌شده و فقط برای کاربران احراز هویت‌شده تعلق می‌گیرد. ` +
        'خریدهای انجام‌شده از طریق کیف پول، کارت‌به‌کارت و خریدهای ثبت‌شده توسط تیم پشتیبانی کارویتا مشمول پورسانت نیستند. ' +
        `هر پورسانت ${COMMISSION_HOLD_DAYS} روز در وضعیت «در انتظار تأیید» می‌ماند و در صورت استرداد وجه یا لغو خرید توسط کاربر، برگشت داده می‌شود؛ اگر پورسانتی پس از تسویه برگشت بخورد، از درآمدهای بعدی نماینده کسر می‌گردد.`,
    },
    {
      id: '4',
      title: 'تسویه',
      body:
        `تبدیل موجودی به شارژ پنل نماینده در هر زمان و با پاداش اعلام‌شده در پنل امکان‌پذیر است. واریز نقدی فقط به شماره شبا/کارتِ ثبت‌شده و احرازشده به نام خود نماینده و با رعایت حداقل مبلغ تسویه (${faNum(params.minPayout)} تومان) انجام می‌شود.`,
    },
    {
      id: '5',
      title: 'تعهدات نماینده',
      body:
        'الف) ارسال پیامک/ایمیل تبلیغاتی ناخواسته (اسپم) حاوی لینک معرف، از هیچ طریقی مجاز نیست. ب) خرید تبلیغ کلیکی (AdWords) روی نام و نشان تجاری کارویتا ممنوع است. ج) جعل نام، نشان، وب‌سایت یا هویت کارویتا ممنوع است. د) دریافت هرگونه وجه اضافه یا وجه علی‌الحساب از کاربر معرفی‌شده، به نام کارویتا یا هر عنوان دیگر، ممنوع است. ه) معرفی خود یا حساب‌های متعلق به خود (خودمعرفی) ممنوع است. و) ارائه‌ی وعده‌ها، تخفیف‌ها و شرایط فروش خارج از متون مصوب کارویتا ممنوع است.',
    },
    {
      id: '6',
      title: 'برند و محتوای تبلیغاتی',
      body:
        'استفاده از نام، نشان و محتوای بصری کارویتا فقط در چارچوب معرفی پلتفرم و با رعایت متون و اقلام تبلیغاتی مصوب مجاز است. تولید محتوای تبلیغاتی اختصاصی که به برند کارویتا منتسب می‌شود، پیش از انتشار باید با کارویتا هماهنگ شود.',
    },
    {
      id: '7',
      title: 'تخلف و فسخ',
      body:
        'در صورت نقض هر یک از بندهای ۵ و ۶، کارویتا می‌تواند حساب نماینده را مسدود، قرارداد را فسخ و پورسانت‌های تسویه‌نشده را ضبط کند. ثبت تخلفات و اخطارها در سوابق پنل نماینده انجام می‌شود.',
    },
    {
      id: '8',
      title: 'محرمانگی و حفاظت از داده',
      body:
        'اطلاعات کاربران معرفی‌شده (نظیر شماره تماس، اطلاعات شرکت و سوابق خرید) در اختیار نماینده قرار می‌گیرد؛ نگهداری، پردازش یا استفاده از این اطلاعات خارج از سامانه کارویتا و برای اهدافی غیر از موضوع این قرارداد ممنوع است و مسئولیت حقوقی آن بر عهده‌ی نماینده است.',
    },
    {
      id: '9',
      title: 'قانون حاکم و حل اختلاف',
      body:
        'این قرارداد تابع قوانین جمهوری اسلامی ایران، از جمله قانون تجارت الکترونیک و قانون حمایت از داده‌هاست. در صورت بروز اختلاف، ابتدا موضوع در کارویتا بررسی و کارشناسی می‌شود و در صورت عدم توافق، رسیدگی در صلاحیت دادگاه‌های شهرستان بابل (استان مازندران) خواهد بود.',
    },
    {
      id: '10',
      title: 'امضای الکترونیکی',
      body:
        'پذیرش این قرارداد در پنل کارویتا، با ثبت زمان پذیرش، نشانی اینترنتی (IP)، نسخه و هشِ اثر متن پذیرفته‌شده، به منزله‌ی امضای الکترونیکی معتبر و پذیرش کامل و بدون قید و شرط آن است و برای طرفین لازم‌الاجراست.',
    },
  ];
}

/** استخراج اطلاعات هویتی طرف دوم از رکورد ثبت‌نام کاربر (منبع معتبر: سرور) */
export function buildContractPartyTwo(user: User, company?: Company | null): ContractPartyTwo {
  const fullName =
    [user.first_name, user.last_name].filter(Boolean).join(' ').trim() ||
    (user.name || '').trim() ||
    `کاربر ${user.mobile}`;
  return {
    full_name: fullName,
    national_code: user.national_code || null,
    mobile: user.mobile,
    email: user.email || null,
    job_title: user.job_title || null,
    company_name: company?.name || null,
    city: company?.city || null,
    address: company?.address || null,
    account_created_at: user.created_at || null,
  };
}

/**
 * ساخت داده‌ی کامل قرارداد (متن + اطلاعات طرفین + هش محتوا).
 * هش روی «نسخه + بندها + اطلاعات طرف دوم» محاسبه می‌شود تا پس از پذیرش،
 * هرگونه تغییر در متن یا اطلاعات سند قابل تشخیص باشد.
 */
export function buildPartnerContract(user: User): PartnerContractData {
  const settings = db.partnerSettings;
  const company = db.getCompanyByUserId(user.id) || null;
  const clauses = buildClauses({
    commissionRate: Number(settings?.default_commission_rate ?? 10),
    minPayout: Number(settings?.min_payout_amount ?? 500000),
  });
  const party_two = buildContractPartyTwo(user, company);

  const content_hash = crypto
    .createHash('sha256')
    .update(JSON.stringify({ version: PARTNER_CONTRACT_VERSION, clauses, party_two }))
    .digest('hex');

  return {
    version: PARTNER_CONTRACT_VERSION,
    title: 'قرارداد همکاری در فروش و نمایندگی کارویتا',
    subtitle: `نسخه ${PARTNER_CONTRACT_VERSION} — اعتبار یک‌ساله از تاریخ پذیرش`,
    party_one: {
      company_name: OFFICIAL_SELLER_INFO.company_name,
      national_id: OFFICIAL_SELLER_INFO.national_id,
      registration_number: OFFICIAL_SELLER_INFO.registration_number,
      address: OFFICIAL_SELLER_INFO.address,
      phone: OFFICIAL_SELLER_INFO.phone,
      website: OFFICIAL_SELLER_INFO.website,
    },
    party_two,
    defaults: {
      commission_rate: Number(settings?.default_commission_rate ?? 10),
      commission_window_months: COMMISSION_WINDOW_MONTHS,
      hold_days: COMMISSION_HOLD_DAYS,
      min_payout_amount: Number(settings?.min_payout_amount ?? 500000),
    },
    clauses,
    content_hash,
  };
}

/** اسنپ‌شات قابل ذخیره در رکورد نماینده (سند پذیرش) */
export function buildPartnerContractSnapshot(user: User) {
  const contract = buildPartnerContract(user);
  return {
    version: contract.version,
    content_hash: contract.content_hash,
    party_two: contract.party_two,
    party_one: contract.party_one,
    defaults: contract.defaults,
  };
}

/** رشته‌ی JSON اسنپ‌شات برای ذخیره در فایل دیتابیس */
export function serializePartnerContractSnapshot(user: User): string {
  return JSON.stringify(buildPartnerContractSnapshot(user));
}
