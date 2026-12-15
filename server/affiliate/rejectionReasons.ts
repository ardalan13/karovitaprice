/**
 * لیست استاندارد دلایل رد درخواست نمایندگی.
 * مدیر یا پشتیبان از این لیست انتخاب می‌کند؛ می‌تواند «دلیل دیگر» را هم دستی تایپ کند.
 */
export const STANDARD_REJECTION_REASONS: Array<{ code: string; label: string; description: string }> = [
  {
    code: 'NATIONAL_CODE_MISMATCH',
    label: 'عدم تطابق کد ملی ثبت‌شده با عکس کارت ملی',
    description: 'کد ملی تایپ‌شده توسط متقاضی با کد ملی روی عکس کارت ملی مطابقت ندارد.',
  },
  {
    code: 'NATIONAL_CODE_INVALID',
    label: 'کد ملی نامعتبر',
    description: 'کد ملی واردشده در فرم ساختار ریاضی کد ملی معتبر ایران را ندارد.',
  },
  {
    code: 'NATIONAL_ID_CARD_BLUR',
    label: 'عکس کارت ملی ناخوانا یا تار',
    description: 'عکس کارت ملی آپلودشده کیفیت کافی برای بررسی ندارد؛ لطفاً عکس واضح‌تری آپلود شود.',
  },
  {
    code: 'NATIONAL_ID_CARD_INCOMPLETE',
    label: 'عکس کارت ملی ناقص است',
    description: 'عکس کارت ملی یا بخشی از آن (پشت/رو) در عکس مشخص نیست یا بریده شده.',
  },
  {
    code: 'NATIONAL_ID_CARD_EXPIRED',
    label: 'کارت ملی منقضی‌شده',
    description: 'تاریخ انقضای کارت ملی منقضی‌شده است یا عکس کارت ملی موقت / المثنی است.',
  },
  {
    code: 'NATIONAL_ID_CARD_MISMATCH',
    label: 'نام روی کارت ملی با نام فرم مغایرت دارد',
    description: 'نام و نام خانوادگی روی کارت ملی با نام ثبت‌شده در فرم درخواست یکسان نیست.',
  },
  {
    code: 'INCOMPLETE_ACTIVITY',
    label: 'حوزه فعالیت نامشخص یا ناکافی',
    description: 'توضیح حوزه فعالیت متقاضی مبهم، ناقص یا نامعتبر است. لطفاً جزئیات بیشتری بنویسید.',
  },
  {
    code: 'SUSPICIOUS_INDICATORS',
    label: 'نشانه‌های غیرواقعی بودن اطلاعات',
    description: 'ترکیبی از اطلاعات (حوزه فعالیت، شهر، مدرک/فروش) نشانه‌هایی از اطلاعات ساختگی دارد.',
  },
  {
    code: 'NO_CLEAR_BUSINESS_MODEL',
    label: 'فاقد مدل کسب‌وکار مشخص',
    description: 'توضیحات متقاضی نشان‌دهنده عدم آشنایی با فروش یا مدل درآمدی کارویتا است.',
  },
];

/** پیدا کردن برچسب استاندارد از روی کد */
export function getRejectionLabel(code: string): string {
  const found = STANDARD_REJECTION_REASONS.find((r) => r.code === code);
  return found ? found.label : code;
}
