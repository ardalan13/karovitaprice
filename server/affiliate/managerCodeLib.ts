/**
 * منطق خالص تولید کد معرف مدیر فروش (بدون وابستگی به db) — قابل تست واحد.
 */

const PERSIAN_TO_LATIN: Record<string, string> = {
  'آ': 'a', 'ا': 'a', 'أ': 'a', 'إ': 'a', 'ء': '', 'ئ': 'e', 'ي': 'i', 'ی': 'i',
  'ب': 'b', 'پ': 'p', 'ت': 't', 'ث': 's', 'ج': 'j', 'چ': 'ch', 'ح': 'h', 'خ': 'kh',
  'د': 'd', 'ذ': 'z', 'ر': 'r', 'ز': 'z', 'ژ': 'zh', 'س': 's', 'ش': 'sh', 'ص': 's',
  'ض': 'z', 'ط': 't', 'ظ': 'z', 'ع': 'a', 'غ': 'gh', 'ف': 'f', 'ق': 'gh',
  'ک': 'k', 'ك': 'k', 'گ': 'g', 'ل': 'l', 'م': 'm', 'ن': 'n', 'و': 'v',
  'ه': 'h', 'ة': 'h',
  // حروف عربی کم‌کاربرد
  'ٱ': 'a', 'ٲ': 'a', 'ٳ': 'a', 'ٹ': 't', 'ڈ': 'd', 'ڑ': 'r', 'ں': 'n',
  'ھ': 'h', 'ۂ': 'h', 'ۃ': 'h', '۠': '', 'ٰ': '',
};

// نویسه‌هایی که باید حذف شوند (فاصله، نیم‌فاصله، اعراب، اعداد، علائم، حروف خارج از A-Z/فارسی)
const STRIP_SET = new Set(
  ' \t\u200c\u200f\u200e\u064b\u064c\u064d\u064e\u064f\u0650\u0651\u0652\u0670٠١٢٣٤٥٦٧٨٩0123456789._-–—()«»"\'،؛:?!*#@$^&+=|\\/~`%[]{}<>/'
);

/**
 * تبدیل نام فارسی/عربی به معادل لاتین خلاصه‌شده (فقط A-Z، حداکثر ۱۲ کاراکتر).
 * مثال: «علی رضایی» → ALIRZAII (و کد نهایی حداکثر ۵ کاراکتر: ALIRZ)
 */
export function transliterateNameToLatin(input: string): string {
  const raw = String(input || '');
  let out = '';
  for (const ch of raw) {
    if (STRIP_SET.has(ch)) continue;
    const mapped = PERSIAN_TO_LATIN[ch];
    if (mapped !== undefined) { out += mapped; continue; }
    if (/[a-zA-Z]/.test(ch)) { out += ch; continue; }
    // نویسه ناشناخته: حذف
  }
  return out.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 12);
}

/**
 * یکدست‌سازی کد معرف مدیر فروش: حذف فاصله/جداکننده، تبدیل ارقام فارسی/عربی به لاتین
 * و تبدیل حروف به بزرگ تا مقایسه به بزرگی و کوچکی حروف حساس نباشد.
 */
export function normalizeSalesManagerCode(input?: string | null): string {
  return String(input ?? '')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/** حداکثر طول کد معرف مدیر فروش (کاراکتر) */
export const SALES_MANAGER_CODE_MAX_LENGTH = 5;

/** آیا کد مدیر فروش از نظر شکل معتبر است؟ (۳ تا ۵ کاراکتر لاتین/رقمی) */
export function isValidSalesManagerCodeShape(input?: string | null): boolean {
  const code = normalizeSalesManagerCode(input);
  return /^[A-Z0-9]{3,5}$/.test(code);
}

/**
 * کدهای کاندید برای یک مدیر فروش — به ترتیب اولویت.
 * پایه‌ی کد، حداکثر ۵ حرف اول نام انگلیسی مدیر فروش است؛ در صورت تداخل،
 * پسوند عددی ضمن حفظ سقف ۵ کاراکتر اضافه می‌شود.
 */
export function buildSalesManagerCodeCandidates(fullName: string, userId: number): string[] {
  const out: string[] = [];
  const addVariants = (base: string) => {
    const trimmed = base.slice(0, SALES_MANAGER_CODE_MAX_LENGTH);
    if (trimmed.length >= 3) out.push(trimmed);
    for (let n = 1; n <= 99; n++) {
      const suffix = String(n);
      const prefix = trimmed.slice(0, SALES_MANAGER_CODE_MAX_LENGTH - suffix.length);
      if (prefix.length < 2) break;
      out.push(`${prefix}${suffix}`);
    }
  };
  const fromName = transliterateNameToLatin(fullName);
  if (fromName.length >= 3) addVariants(fromName);
  addVariants(`SM${userId}`);
  return [...new Set(out)].filter((c) => c.length >= 3 && c.length <= SALES_MANAGER_CODE_MAX_LENGTH);
}


/** شکل حداقلی کاربر برای تطبیق کد مدیر فروش (برای تست‌های خالص) */
export interface ManagerCodeCarrier {
  agent_referral_code?: string | null;
  sales_manager_code?: string | null;
  legacy_sales_manager_codes?: string[] | null;
}

/** یکدست‌سازی فهرست کدهای legacy و حذف تکراری/خالی */
export function normalizeManagerCodeList(list?: string[] | null): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of list || []) {
    const code = normalizeSalesManagerCode(raw);
    if (!code || seen.has(code)) continue;
    seen.add(code);
    out.push(code);
  }
  return out;
}

/**
 * همه کدهای قابل‌قبول یک مدیر: کد یکپارچه agent_referral_code، آینه sales_manager_code
 * و کدهای قدیمی legacy_sales_manager_codes (برای سازگاری لینک‌های قبلی).
 */
export function collectManagerCodes(user?: ManagerCodeCarrier | null): string[] {
  if (!user) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of [user.agent_referral_code, user.sales_manager_code, ...(user.legacy_sales_manager_codes || [])]) {
    const code = normalizeSalesManagerCode(raw);
    if (!code || seen.has(code)) continue;
    seen.add(code);
    out.push(code);
  }
  return out;
}

/** آیا کد واردشده (با هر شکل نوشتاری) متعلق به این کاربر است؟ */
export function matchesManagerCode(user: ManagerCodeCarrier | null | undefined, input?: string | null): boolean {
  const normalized = normalizeSalesManagerCode(input);
  if (!normalized) return false;
  return collectManagerCodes(user).includes(normalized);
}
