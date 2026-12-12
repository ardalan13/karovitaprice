/**
 * تبدیل تاریخ شمسی (هجری خورشیدی) و میلادی — بدون هیچ کتابخانه خارجی.
 *
 * چرا این فایل: تنها ورودی تاریخ در پنل مدیریت (ویرایش و تمدید اشتراک) قبلاً
 * از type="date" استفاده می‌کرد که مرورگر آن را میلادی نشان می‌داد، در حالی که
 * كل پلتفرم تاریخ‌ها را شمسی نشان می‌دهد. این ماژول تبدیل دوطرفه را فراهم می‌کند.
 *
 * الگوریتم: همان الگوریتم استاندارد تقویم جلالی (jalaali) با ضرایب سی‌وسه‌ساله.
 * صحت آن در تست روی بازه وسیعی از تاریخ‌ها با Intl.DateTimeFormat('fa-IR-u-ca-persian')
 * مرورگر/Node مقایسه شده است.
 */

const div = (a, b) => Math.trunc(a / b);
const mod = (a, b) => a - Math.trunc(a / b) * b;

const BREAKS = [
  -61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192,
  2262, 2324, 2394, 2456, 3178,
];

/** محاسبه سال کبیسه و روز شروع سال شمسی در تقویم میلادی */
function jalCal(jy, withoutLeap) {
  const bl = BREAKS.length;
  const gy = jy + 621;
  let leapJ = -14;
  let jp = BREAKS[0];
  let jm;
  let jump = 0;
  let leap = 0;
  let n;

  if (jy < jp || jy >= BREAKS[bl - 1]) {
    throw new Error('سال شمسی نامعتبر است: ' + jy);
  }

  for (let i = 1; i < bl; i += 1) {
    jm = BREAKS[i];
    jump = jm - jp;
    if (jy < jm) break;
    leapJ = leapJ + div(jump, 33) * 8 + div(mod(jump, 33), 4);
    jp = jm;
  }

  n = jy - jp;
  leapJ = leapJ + div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;

  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;

  if (!withoutLeap) {
    if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
    leap = mod(mod(n + 1, 33) - 1, 4);
    if (leap === -1) leap = 4;
  }

  return { leap, gy, march };
}

/** شماره روز در تقویم میلادی مطلق (Gregorian day number) */
function g2d(gy, gm, gd) {
  let d =
    div((gy + div(gm - 8, 6) + 100100) * 1461, 4) +
    div(153 * mod(gm + 9, 12) + 2, 5) +
    gd -
    34840408;
  d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  return d;
}

/** میلادی از شماره روز مطلق */
function d2g(jdn) {
  let j = 4 * jdn + 139361631;
  j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(mod(j, 1461), 4) * 5 + 308;
  const gd = div(mod(i, 153), 5) + 1;
  const gm = mod(div(i, 153), 12) + 1;
  const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
  return { gy, gm, gd };
}

/** شمسی -> شماره روز مطلق */
function j2d(jy, jm, jd) {
  const r = jalCal(jy, true);
  return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
}

/** شماره روز مطلق -> شمسی */
function d2j(jdn) {
  let gy = d2g(jdn).gy;
  let jy = gy - 621;
  const r = jalCal(jy, false);
  const jdn1f = g2d(gy, 3, r.march);
  let jd;
  let jm;
  let k = jdn - jdn1f;

  if (k >= 0) {
    if (k <= 185) {
      jm = 1 + div(k, 31);
      jd = mod(k, 31) + 1;
      return { jy, jm, jd };
    }
    k -= 186;
  } else {
    jy -= 1;
    k += 179;
    if (r.leap === 1) k += 1;
  }

  jm = 7 + div(k, 30);
  jd = mod(k, 30) + 1;
  return { jy, jm, jd };
}

export const JALALI_MONTHS = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
];

/** اعداد لاتین را به اعداد فارسی تبدیل می‌کند */
export function toFaDigits(value) {
  return String(value ?? '').replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}

/** میلادی -> شمسی */
export function toJalali(gy, gm, gd) {
  return d2j(g2d(gy, gm, gd));
}

/** شمسی -> میلادی */
export function toGregorian(jy, jm, jd) {
  return d2g(j2d(jy, jm, jd));
}

/** تعداد روزهای یک ماه شمسی (اسفند در سال کبیسه ۳۰ روز) */
export function jalaliMonthDays(jy, jm) {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  return jalCal(jy, false).leap === 0 ? 30 : 29;
}

/** تاریخ امروز به شمسی */
export function todayJalali() {
  const now = new Date();
  return toJalali(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/**
 * رشته تاریخ میلادی ('YYYY-MM-DD' یا ISO کامل) -> { jy, jm, jd }
 * ورودی خالی/نامعتبر -> null
 */
export function isoToJalali(value) {
  if (!value) return null;
  const s = String(value).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const gy = Number(m[1]);
  const gm = Number(m[2]);
  const gd = Number(m[3]);
  if (!gy || gm < 1 || gm > 12 || gd < 1 || gd > 31) return null;
  return toJalali(gy, gm, gd);
}

/** شمسی -> رشته میلادی 'YYYY-MM-DD' */
export function jalaliToIso(jy, jm, jd) {
  const g = toGregorian(jy, jm, jd);
  const p = (n) => String(n).padStart(2, '0');
  return `${g.gy}-${p(g.gm)}-${p(g.gd)}`;
}

/** نمایش شمسی خوانا با اعداد فارسی، مثل ۱۴۰۵/۰۹/۱۸ */
export function formatJalaliIso(value) {
  const j = isoToJalali(value);
  if (!j) return '—';
  return toFaDigits(
    `${j.jy}/${String(j.jm).padStart(2, '0')}/${String(j.jd).padStart(2, '0')}`
  );
}

/** ISO + n روز */
export function addDaysIso(value, days) {
  const base = value ? new Date(`${String(value).slice(0, 10)}T00:00:00Z`) : new Date();
  const target = new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
  return target.toISOString().split('T')[0];
}
