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
 * مثال: «علی رضایی» → ALIREZAEI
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

/**
 * کدهای کاندید برای یک مدیر فروش — به ترتیب اولویت.
 */
export function buildSalesManagerCodeCandidates(fullName: string, userId: number): string[] {
  const candidates: string[] = [];
  const fromName = transliterateNameToLatin(fullName);
  if (fromName.length >= 3) {
    candidates.push(fromName);
    candidates.push(`${fromName}${userId}`);
  }
  candidates.push(`SM${userId}`);
  return candidates;
}
