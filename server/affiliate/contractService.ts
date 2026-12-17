import crypto from 'crypto';
import { db, User, Company, AffiliateApplication, AffiliateContractLevel, AffiliateContractAcceptance, normalizeNationalCodeInput } from '../db';
import { OFFICIAL_SELLER_INFO } from '../taxInvoiceService';
import { getEffectiveAffiliateRole } from './authService';

/**
 * قرارداد نمایندگی/مدیریت فروش کارویتا — نسخه ۲٫۰
 * ------------------------------------------------------------------
 * متن قرارداد روی سرور تولید می‌شود تا:
 *  ۱) کاربر نتواند متن را دست‌کاری کند (متن و هش در سرور ساخته می‌شود).
 *  ۲) در لحظه‌ی پذیرش، اسنپ‌شات کامل طرفین + نسخه، هش محتوا، زمان و IP
 *     ذخیره شود (سند امضای الکترونیکی — بند آخر هر قرارداد).
 *  ۳) با تغییر هر بند یا پیوست نرخ، پذیرشِ نسخه‌ی جاری اجباری شود.
 * توجه: نرخ پورسانت در متن قرارداد به پیوستِ «تنظیمات پورسانت»
 * (db.affiliateCommissionSettings) ارجاع داده می‌شود تا مدیر بتواند
 * بدون تغییر متن/نسخه‌ی قرارداد، نرخ‌ها را از پنل مدیریت تغییر دهد.
 */

export const AGENT_CONTRACT_VERSION = '2.0';
export const MANAGER_CONTRACT_VERSION = '2.0';
export const COMMISSION_WINDOW_MONTHS = 12;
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
  effective_affiliate_role: string;
}

export interface AffiliateContractData {
  version: string;
  level: AffiliateContractLevel;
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
    agent_commission_rate: number;
    manager_commission_rate: number;
    commission_window_months: number;
    commission_hold_days: number;
  };
  clauses: ContractClause[];
  content_hash: string;
}

const faNum = (n: number | string) => Number(n || 0).toLocaleString('fa-IR');
const fa = (n: number | string) => `${faNum(n)}٪`;

function buildClauses(level: AffiliateContractLevel, agentRate: number, managerRate: number): ContractClause[] {
  const A = fa(agentRate);
  const M = fa(managerRate);
  if (level === 'agent') {
    return [
      {
        id: '1',
        title: 'موضوع قرارداد',
        body: 'معرفی پلتفرم کارویتا (سامانه یکپارچه مدیریت کسب‌وکار، CRM و اتوماسیون فروش) به اشخاص حقیقی و حقوقی، از طریق لینک یا کد معرف اختصاصی نماینده، و دریافت سهم از خریدهای واقعی کاربران معرفی‌شده ذیل شرایط این قرارداد.',
      },
      {
        id: '2',
        title: 'مدت قرارداد',
        body: 'این قرارداد از تاریخ پذیرش در پنل به مدت یک سال اعتبار دارد. تمدید فقط با پذیرش دوباره‌ی متن در پنل انجام می‌شود. پس از پایان یا فسخ، برای خریدهای جدید پورسانتی تعلق نمی‌گیرد؛ اما مانده‌ی قابل‌تسویه‌ی متعلق به دوران اعتبار همچنان قابل تسویه است و پرداخت آن تکلیف کارویتا می‌ماند.',
      },
      {
        id: '3',
        title: 'پورسانت نماینده فروش',
        body:
          `الف) نرخ پایه‌ی نماینده‌ی فروش ${A} از مبلغ خالص پرداختیِ کاربر معرفی‌شده (بدون مالیات بر ارزش افزوده و پس از تخفیف) است؛ نرخ جاری در پیوست «تنظیمات پورسانت» پنل کارویتا اعلام می‌شود و مبنای محاسبه، نرخ فعال در زمان هر تراکنش است. ` +
          `ب) پورسانت فقط تا ${COMMISSION_WINDOW_MONTHS} ماه از ثبت‌نام هر کاربر معرفی‌شده و فقط برای خریدهای واقعی و تأییدشده‌ی کاربران احرازشده تعلق می‌گیرد. ` +
          'ج) خرید از کیف پول، کارت‌به‌کارت یا خرید ثبت‌شده توسط پشتیبانی مشمول پورسانت نیست مگر آنکه در پنل به‌صراحت «قابل‌پورسانت» ثبت شود. ' +
          `د) هر پورسانت ${COMMISSION_HOLD_DAYS} روز در وضعیت انتظار می‌ماند؛ در صورت استرداد یا لغو خرید بازگردانده می‌شود. برگشت پورسانت پس از تسویه، حداکثر ظرف ۹۰ روز از تاریخ خرید و صرفاً تا سقف مانده‌ی قابل‌برداشت نماینده از درآمدهای آتی کسر می‌شود. ` +
          'ه) تغییر نرخ پورسانت فقط با اعلام در پنل و حداقل ۳۰ روز پیش از اجرا معتبر است و نسبت به خریدهای پیش از آن عطف‌به‌ماسبق ندارد.',
      },
      {
        id: '4',
        title: 'تسویه',
        body:
          'الف) تبدیل به شارژ پنل نماینده در هر زمان و با پاداش اعلام‌شده در پنل امکان‌پذیر است. ' +
          'ب) واریز نقدی فقط به شبای ثبت‌شده و احرازشده به نام خود نماینده و با رعایت حداقل مبلغ تسویه‌ی اعلام‌شده در پنل انجام می‌شود. ' +
          'ج) مانده‌ی قابل‌برداشت حداکثر تا دهم ماه بعد تسویه می‌گردد؛ در صورت تأخیر بیش از ۱۵ روز، کارویتا پرداخت را اولویتاً انجام می‌دهد. ' +
          'د) کسور قانونی و تکلیف مالیاتی هر طرف تابع قوانین جاری جمهوری اسلامی ایران است.',
      },
      {
        id: '5',
        title: 'تعهدات نماینده',
        body:
          'الف) ارسال پیامک یا ایمیل تبلیغاتی ناخواسته (اسپم) حاوی لینک معرف ممنوع است. ' +
          'ب) خرید تبلیغ کلیکی روی نام و نشان تجاری کارویتا ممنوع است. ' +
          'ج) جعل نام، نشان، وب‌سایت یا هویت کارویتا ممنوع است. ' +
          'د) دریافت هرگونه وجه از کاربر معرفی‌شده به نام کارویتا یا هر عنوان دیگر ممنوع است. ' +
          'ه) معرفی خود یا حساب‌های متعلق به خود (خودمعرفی) ممنوع است. ' +
          'و) ارائه‌ی وعده، تخفیف یا شرایط فروش خارج از متون مصوب کارویتا ممنوع است.',
      },
      {
        id: '6',
        title: 'تعهدات کارویتا',
        body:
          'الف) ارائه‌ی لینک و کد معرف فعال، گزارش شفاف وضعیت کاربران معرفی‌شده و محاسبه‌ی پورسانت در پنل. ' +
          'ب) اطلاع‌رسانی تغییرات نرخ، قواعد تسویه و متن قرارداد حداقل ۳۰ روز پیش از اجرا. ' +
          'ج) تسویه‌ی مانده‌ی قابل‌برداشت طبق بند ۴، از جمله پس از فسخ، در مهلت مقرر.',
      },
      {
        id: '7',
        title: 'تخلف و فسخ',
        body:
          'الف) در صورت نقض بند ۵، کارویتا ابتدا اخطار کتبی یا پنلی صادر می‌کند و ۱۵ روز مهلت رفع تخلف می‌دهد؛ مگر تخلف سنگین (اسپم سازمان‌یافته، جعل هویت یا برند، دریافت وجه از کاربر، خودمعرفی اثبات‌شده) که مسدودسازی فوری جایز است. ' +
          'ب) ضبط پورسانت تسویه‌نشده فقط در تخلف سنگین اثبات‌شده و به‌اندازه‌ی اثر مالی تخلف مجاز است. ' +
          'ج) فسخ بدون دلیل هر طرف فقط با اخطار کتبی ۳۰ روزه معتبر است؛ مانده‌ی قابل‌برداشت تا روز اجرا تسویه می‌شود. ' +
          'د) جبران خسارت ناشی از نقض هر طرف تابع اثبات واقعی خسارت و قانون حاکم است.',
      },
      {
        id: '8',
        title: 'برند و محتوای تبلیغاتی',
        body: 'استفاده از نام، نشان و اقلام بصری کارویتا فقط در چارچوب معرفی پلتفرم و با اقلام مصوب مجاز است. تولید محتوای منتسب به برند کارویتا پیش از انتشار نیازمند هماهنگی است.',
      },
      {
        id: '9',
        title: 'محرمانگی و حفاظت از داده',
        body: 'نماینده موظف است اطلاعات کاربران معرفی‌شده (تماس، شرکت، سوابق خرید) را فقط در سامانه کارویتا و در چارچوب موضوع قرارداد نگه دارد. استفاده خارج از سامانه، انتقال به ثالث یا استفاده‌ی بازاریابی شخصی خارج از چارچوب ممنوع است و مسئولیت حقوقی آن بر عهده‌ی نماینده است. تعهد محرمانگی تا ۲ سال پس از خاتمه باقی می‌ماند.',
      },
      {
        id: '10',
        title: 'ارتقا به مدیر فروش',
        body: 'نماینده‌ی فروش پس از ثبت ۳ مشتری تأییدشده با خرید واقعی می‌تواند درخواست ارتقا به مدیر فروش (سطح ۲) ثبت کند. ارتقا منوط به تأیید مدیریت کارویتا و پذیرش مستقل قرارداد مدیر فروش است؛ پذیرش سطح ۱ مجوز فروش تیمی نیست.',
      },
      {
        id: '11',
        title: 'سطح خدمات',
        body: 'کارویتا کوشش متعارف می‌کند لینک معرف، پنل و گزارش‌ها در دسترس باشند. قطعیِ زیرساختیِ ناگزیر موجب سقوط تعهد پورسانت نسبت به خریدهای معتبر ثبت‌شده در همان بازه نمی‌شود و در صورت اختلال تمدیدشده، جبران در پنل اعلام می‌گردد.',
      },
      {
        id: '12',
        title: 'قانون حاکم و حل اختلاف',
        body: 'این قرارداد تابع قوانین جمهوری اسلامی ایران است. اختلاف ابتدا از طریق مذاکره و بررسی کارویتا حل می‌شود؛ در صورت عدم توافق ظرف ۳۰ روز، رسیدگی در صلاحیت مراجع قضایی شهرستان بابل (استان مازندران) است.',
      },
      {
        id: '13',
        title: 'تمامیت قرارداد و تغییر شروط',
        body: 'این متن به‌همراه پیوست نرخ جاری پنل، کل توافق طرفین است. تغییر در نرخ یا قواعد مالی بدون اخطار ۳۰ روزه‌ی بند ۳ معتبر نیست. واگذاری قرارداد به ثالث بدون رضایت کتبی طرف دیگر ممنوع است. رابطه‌ی طرفین پیمانکاری و همکاری تجاری مستقل است و رابطه‌ی استخدامی یا کارگری-کارفرمایی ایجاد نمی‌کند.',
      },
      {
        id: '14',
        title: 'امضای الکترونیکی و شواهد پذیرش',
        body: 'پذیرش این قرارداد در پنل کارویتا با ثبت زمان، نشانی اینترنتی، نسخه‌ی متن و اثر متن پذیرفته‌شده (Hash)، به‌منزله‌ی امضای الکترونیکی معتبر موضوع قانون تجارت الکترونیک و پذیرش کامل و بدون قید و شرط آن است. نسخه‌ی پذیرفته‌شده روی سرور نگهداری می‌شود و برای طرفین لازم‌الاتباع است.',
      },
    ];
  }

  // level === 'manager'
  return [
    {
      id: '1',
      title: 'موضوع قرارداد',
      body: 'مدیریت تیم فروش کارویتا: جذب و هدایت نمایندگان فروش زیرمجموعه، نظارت بر معرفی مشتری و فروش، و دریافت سهم از فروش کل زیرمجموعه ذیل شرایط این قرارداد. این قرارداد مستقل از قرارداد نماینده‌ی فروش است و جایگزین آن نمی‌شود.',
    },
    {
      id: '2',
      title: 'مدت قرارداد',
      body: 'از تاریخ پذیرش در پنل به مدت یک سال. تمدید با پذیرش دوباره انجام می‌شود. پس از پایان یا فسخ، سهم جدیدی برای فروش تازه تعلق نمی‌گیرد؛ مانده‌ی قابل‌تسویه‌ی دوران اعتبار طبق بند تسویه پرداخت می‌شود.',
    },
    {
      id: '3',
      title: 'سهم مدیر فروش',
      body:
        `الف) سهم پایه‌ی مدیر فروش ${M} از فروش کل زیرمجموعه‌ی ایشان (مجموع فروش نمایندگان تحت مدیریت، پس از تأیید مدیریت و تسویه‌ی مشتری) است؛ نرخ جاری در پیوست «تنظیمات پورسانت» پنل کارویتا اعلام می‌شود و تغییر آن فقط با اخطار ۳۰ روزه و بدون عطف‌به‌ماسبق معتبر است. ` +
        'ب) سهم مدیر فروش علاوه بر پورسانت شخصی ایشان به‌عنوان نماینده است، مگر آنکه در پنل ترتیب دیگری اعلام شده باشد. ' +
        'ج) فروش زیرمجموعه فقط وقتی مشمول سهم است که نماینده‌ی زیرمجموعه نقش فعال و قرارداد معتبر داشته باشد و فروش پس از تأیید نهایی ثبت و قطعی شده باشد. ' +
        `د) سهم با ${COMMISSION_HOLD_DAYS} روز انتظار محاسبه می‌شود و در صورت برگشت فروش، حداکثر ظرف ۹۰ روز از درآمدهای آتی کسر می‌گردد.`,
    },
    {
      id: '4',
      title: 'شرط و فرآیند ارتقا',
      body:
        'الف) شرط حداقلی ثبت درخواست: ۳ مشتری تأییدشده با خرید واقعی در نقش نماینده‌ی فروش. ' +
        'ب) ارتقا پس از تأیید مدیریت کارویتا و پذیرش مستقل همین قرارداد قطعی می‌شود. ' +
        'ج) در صورت عدم تحقق حداقلِ عملکرد تعیین‌شده در پنل، کارویتا پس از اخطار ۳۰ روزه می‌تواند مدیر فروش را به سطح نماینده بازگرداند، بدون آنکه مانده‌ی قطعیِ دوران مدیریت از بین برود.',
    },
    {
      id: '5',
      title: 'تعهدات مدیر فروش',
      body:
        'الف) جذب، آموزش و نظارت متعارف بر نمایندگان زیرمجموعه و گزارش‌دهی رفتار تبلیغاتی آن‌ها به کارویتا. ' +
        'ب) ممنوعیت اسپم، خرید تبلیغ روی برند کارویتا، جعل هویت یا وب‌سایت، دریافت وجه از مشتری به نام کارویتا، خودمعرفی و ایجاد زیرمجموعه صوری. ' +
        'ج) ممنوعیت انتقال یا فروش جایگاه مدیریت فروش یا دسترسی پنل به ثالث. ' +
        'د) گزارش‌دهی شفاف عملکرد تیم و همکاری با ممیزی کارویتا در صورت اختلاف آماری.',
    },
    {
      id: '6',
      title: 'تعهدات کارویتا',
      body:
        'الف) نمایش شفاف حجم فروش زیرمجموعه، سهم مدیریت و نرخ جاری در پنل. ' +
        'ب) اطلاع‌رسانی ۳۰ روزه‌ی تغییرات نرخ و قواعد. ' +
        'ج) تسویه‌ی مانده‌ی قطعی طبق بند ۷.',
    },
    {
      id: '7',
      title: 'تسویه',
      body: 'واریز به شبای احرازشده‌ی شخصی، رعایت حداقل مبلغ پنل، پرداخت حداکثر تا دهم ماه بعد؛ کسور قانونی تابع قوانین جاری است. مانده‌ی قطعی پس از فسخ یا تنزل سطح نیز تسویه می‌شود.',
    },
    {
      id: '8',
      title: 'تخلف، تنزل و فسخ',
      body: 'نقض بند ۵ تخلف سنگین محسوب و موجب اخطار فوری، تعلیق یا تنزل سطح و در صورت اثبات، فسخ است. ضبط صرفاً مربوط به اثر مالی تخلف اثبات‌شده است. فسخ بدون دلیل با اخطار ۳۰ روزه انجام می‌شود و حقوق مکتسبه‌ی قطعی محفوظ است.',
    },
    {
      id: '9',
      title: 'محرمانگی و داده',
      body: 'داده‌های مشتریان و نمایندگان زیرمجموعه فقط در سامانه کارویتا و در چارچوب این قرارداد قابل استفاده است؛ استفاده‌ی خارج از سامانه ممنوع و تعهد تا ۲ سال پس از خاتمه باقی می‌ماند.',
    },
    {
      id: '10',
      title: 'برند و محتوای تبلیغاتی',
      body: 'استفاده از برند کارویتا برای تیم فقط با اقلام مصوب؛ محتوای منتسب به برند پیش از انتشار نیازمند هماهنگی است.',
    },
    {
      id: '11',
      title: 'قانون حاکم و حل اختلاف',
      body: 'قوانین جمهوری اسلامی ایران؛ مذاکره، سپس مراجع قضایی بابل (مازندران).',
    },
    {
      id: '12',
      title: 'تمامیت قرارداد',
      body: 'این متن و پیوست نرخ پنل، کل توافق سطح ۲ است. رابطه پیمانکاری مستقل است و واگذاری به ثالث ممنوع. تغییر شروط مالی بدون اخطار ۳۰ روزه معتبر نیست.',
    },
    {
      id: '13',
      title: 'امضای الکترونیکی',
      body: 'پذیرش در پنل با ثبت زمان، نشانی اینترنتی، نسخه و اثر متن، امضای الکترونیکی معتبر طبق قانون تجارت الکترونیک است و نسخه‌ی پذیرفته‌شده روی سرور نگهداری می‌شود.',
    },
  ];
}

/** رشته‌ی عددی ساده (بدون جداکننده/فرمت) با حفظ صفر ابتدایی و ارقام لاتین */
function rawIdentifier(value?: string | number | null): string {
  if (value === null || value === undefined) return '';
  return normalizeNationalCodeInput(String(value));
}

function approvedApplicationsOf(userId: number): AffiliateApplication[] {
  return (db.affiliateApplications || [])
    .filter((a) => a.user_id === userId && a.status === 'approved')
    .sort((a, b) => {
      const ta = new Date(a.reviewed_at || a.updated_at || a.created_at).getTime();
      const tb = new Date(b.reviewed_at || b.updated_at || b.created_at).getTime();
      return tb - ta;
    });
}

function firstFilled(...values: Array<string | null | undefined>): string {
  for (const v of values) {
    if (v !== null && v !== undefined && String(v).trim()) return String(v).trim();
  }
  return '';
}

function buildContractPartyTwo(user: User, company?: Company | null): ContractPartyTwo {
  // اطلاعات واقعی از پروفایل کاربر؛ در صورت خالی‌بودن، از آخرین درخواست تاییدشده‌ی او
  const approved = approvedApplicationsOf(user.id);
  const extra = <K extends keyof AffiliateApplication>(key: K) => firstFilled(...approved.map((a) => a[key] as string | null | undefined));

  const fullName = firstFilled(
    [user.first_name, user.last_name].filter(Boolean).join(' '),
    user.name,
    extra('full_name')
  );
  const nationalCode = rawIdentifier(firstFilled(user.national_code, extra('national_code')));
  const mobile = rawIdentifier(firstFilled(user.mobile, extra('mobile')));

  return {
    full_name: fullName || mobile,
    national_code: nationalCode || null,
    mobile,
    email: firstFilled(user.email, extra('email')) || null,
    job_title: firstFilled(user.job_title, extra('activity_field')) || null,
    company_name: company?.name || null,
    city: firstFilled(company?.city, user.affiliate_city, extra('city')) || null,
    address: firstFilled(company?.address) || null,
    account_created_at: user.created_at || null,
    effective_affiliate_role: getEffectiveAffiliateRole(user),
  };
}

export function getCommissionSettings() {
  const s = db.affiliateCommissionSettings;
  return {
    agent_commission_rate: Number(s?.agent_commission_rate ?? 20),
    manager_commission_rate: Number(s?.manager_commission_rate ?? 5),
    team_incentive_rate: Number(s?.team_incentive_rate ?? 0),
    min_withdrawal_amount: Number(s?.min_withdrawal_amount ?? 100000),
  };
}

export function contractVersionFor(level: AffiliateContractLevel): string {
  return level === 'manager' ? MANAGER_CONTRACT_VERSION : AGENT_CONTRACT_VERSION;
}

export function buildAffiliateContract(user: User, level: AffiliateContractLevel): AffiliateContractData {
  const commission = getCommissionSettings();
  const company = db.getCompanyByUserId(user.id) || null;
  const clauses = buildClauses(level, commission.agent_commission_rate, commission.manager_commission_rate);
  const party_two = buildContractPartyTwo(user, company);
  const version = contractVersionFor(level);
  const title = level === 'manager' ? 'قرارداد مدیریت فروش کارویتا — مدیر فروش (سطح ۲)' : 'قرارداد نمایندگی کارویتا — نماینده فروش (سطح ۱)';

  const content_hash = crypto
    .createHash('sha256')
    .update(JSON.stringify({ version, level, clauses, party_two }))
    .digest('hex');

  return {
    version,
    level,
    title,
    subtitle: `نسخه ${version} — اعتبار یک‌ساله از تاریخ پذیرش`,
    party_one: {
      company_name: OFFICIAL_SELLER_INFO.company_name,
      national_id: rawIdentifier(OFFICIAL_SELLER_INFO.national_id),
      registration_number: rawIdentifier(OFFICIAL_SELLER_INFO.registration_number),
      address: OFFICIAL_SELLER_INFO.address,
      phone: rawIdentifier(OFFICIAL_SELLER_INFO.phone),
      website: OFFICIAL_SELLER_INFO.website,
    },
    party_two,
    defaults: {
      agent_commission_rate: commission.agent_commission_rate,
      manager_commission_rate: commission.manager_commission_rate,
      commission_window_months: COMMISSION_WINDOW_MONTHS,
      commission_hold_days: COMMISSION_HOLD_DAYS,
    },
    clauses,
    content_hash,
  };
}

export function requiredContractLevelFor(user: User): AffiliateContractLevel | null {
  const eff = getEffectiveAffiliateRole(user);
  if (eff === 'manager' || user.affiliate_role === 'manager') return 'manager';
  if (eff === 'agent' || user.affiliate_role === 'agent') return 'agent';
  return null;
}

/** آیا کاربر قرارداد جاریِ لازم برای نقش فعلی‌اش را پذیرفته است؟ */
export function hasAcceptedCurrentContract(user: User, level?: AffiliateContractLevel | null): boolean {
  const lvl = level ?? requiredContractLevelFor(user);
  if (!lvl) return true;
  // استثنای نمایندگان فعلی (تصمیم مدیریتی: فعلاً مستثنا بمانند)
  const exemptIds = db.affiliateSettings?.contract_gate_exempt_user_ids || [];
  if (exemptIds.includes(Number(user.id))) return true;
  const exemptUntil = db.affiliateSettings?.contract_gate_exempt_until;
  if (exemptUntil && new Date(exemptUntil).getTime() > Date.now()) return true;
  const version = contractVersionFor(lvl);
  const expected = buildAffiliateContract(user, lvl);
  return (db.affiliateContractAcceptances || []).some(
    (a) => a.user_id === user.id && a.contract_level === lvl && a.contract_version === version && a.content_hash === expected.content_hash
  );
}

export function getLatestAcceptance(userId: number, level: AffiliateContractLevel): AffiliateContractAcceptance | null {
  const list = (db.affiliateContractAcceptances || [])
    .filter((a) => a.user_id === userId && a.contract_level === level)
    .sort((x, y) => y.id - x.id);
  return list[0] || null;
}

export function recordContractAcceptance(
  user: User,
  level: AffiliateContractLevel,
  ipAddress: string,
  userAgent: string
): { ok: true; acceptance: AffiliateContractAcceptance } | { ok: false; status: number; code: string; error: string } {
  const contract = buildAffiliateContract(user, level);
  const existing = getLatestAcceptance(user.id, level);
  if (existing && existing.content_hash === contract.content_hash && existing.contract_version === contract.version) {
    return {
      ok: false,
      status: 409,
      code: 'CONTRACT_ALREADY_ACCEPTED',
      error: 'این قرارداد برای نسخه‌ی جاری قبلاً پذیرفته شده است.',
    };
  }
  const id = (db.affiliateContractAcceptances || []).reduce((m, a) => Math.max(m, Number(a.id) || 0), 0) + 1;
  const acceptance: AffiliateContractAcceptance = {
    id,
    user_id: user.id,
    contract_level: level,
    contract_version: contract.version,
    contract_title: contract.title,
    content_hash: contract.content_hash,
    party_one: {
      company_name: contract.party_one.company_name,
      national_id: contract.party_one.national_id,
      registration_number: contract.party_one.registration_number,
      address: contract.party_one.address,
      phone: contract.party_one.phone,
    },
    party_two: contract.party_two,
    snapshot: {
      agent_commission_rate: contract.defaults.agent_commission_rate,
      manager_commission_rate: contract.defaults.manager_commission_rate,
      commission_window_months: contract.defaults.commission_window_months,
      commission_hold_days: contract.defaults.commission_hold_days,
    },
    ip_address: ipAddress || 'localhost',
    user_agent: userAgent || 'Unknown User-Agent',
    accepted_at: new Date().toISOString(),
  };
  db.affiliateContractAcceptances = [...(db.affiliateContractAcceptances || []), acceptance];
  db.saveToFile();
  return { ok: true, acceptance };
}
