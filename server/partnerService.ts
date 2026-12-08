import {
  db,
  User,
  Order,
  Transaction,
  Partner,
  Commission,
  Payout,
  PartnerSettings,
} from './db';
import { logFinancialEvent } from './auditLogger';
import { notifyCommissionEarned, notifyPayoutPaid } from './notificationService';

/**
 * سرویس نمایندگی (Affiliate / Partners) - کارویتا
 * ------------------------------------------------------------------
 * قواعد کسب‌وکار (فاز ۱ - بک‌اند):
 *  ۱) هر نماینده یک کد معرف یکتا دارد که با آن زیرمجموعه جذب می‌کند.
 *  ۲) خودمعرفی (representative === referred user) ممنوع است.
 *  ۳) پورسانت روی «مبلغ خالص بدون ارزش افزوده» محاسبه می‌شود.
 *  ۴) نرخ پورسانت: اولویت با نرخ اختصاصی نماینده؛ در غیر این صورت نرخ پیش‌فرض سراسری.
 *  ۵) برای هر سفارش فقط یک پورسانت ثبت می‌شود (idempotent).
 */

/** نرخ مالیات بر ارزش افزوده (هم‌راستا با taxInvoiceService) */
export const VAT_RATE = 0.10;

/** وضعیت‌هایی که پورسانت از آن‌ها قابل تسویه است */
const PAYABLE_STATUSES: Commission['status'][] = ['approved'];

/** حداکثر تلاش برای ساخت کد یکتا */
const MAX_CODE_ATTEMPTS = 25;

/** کاراکترهای مجاز در کد معرف (بدون حروف مشابه‌برانگیز) */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface PartnerOperationResult<T = any> {
  success: boolean;
  message: string;
  data?: T;
  /** کد ماشین‌خوان برای خطاهای مشخص (مثلاً BANK_INFO_INCOMPLETE) */
  code?: string;
}

export interface PartnerSummary {
  partner: Partner;
  user?: User | null;
  referred_users_count: number;
  commissions_count: number;
  total_commission: number;
  pending_commission: number;
  approved_commission: number;
  paid_commission: number;
  total_paid_out: number;
  available_for_payout: number;
}

export interface PartnerOrderContext {
  order: Order;
  transaction?: Transaction | null;
}

/**
 * اگر کاربرِ یک نماینده دیگر در سامانه وجود نداشته باشد (حذف شده) و وضعیت او هنوز
 * به «سابق» تغییر نکرده، رکورد را به نماینده سابق تبدیل می‌کند تا در تب «نمایندگان»
 * نمایش داده نشود و به «نمایندگان سابق» منتقل شود. سوابق (پورسانت، تسویه، زیرمجموعه)
 * دست‌نخورده و قابل گزارش‌گیری باقی می‌ماند.
 * @returns true اگر تغییری اعمال شد.
 */
function healFormerPartner(p: Partner): boolean {
  if (p.status === 'former') return false;
  if (db.getUserById(p.user_id)) return false;
  const now = new Date().toISOString();
  p.status = 'former';
  p.former_name = p.former_name || `کاربر #${p.user_id}`;
  p.former_at = p.former_at || now;
  p.updated_at = now;
  return true;
}

// ------------------------------------------------------------------
// ابزارهای پایه
// ------------------------------------------------------------------

/** نرمال‌سازی کد معرف (حذف فاصله، بزرگ‌کردن حروف) */
export function normalizeReferralCode(code?: string | null): string {
  return String(code || '').trim().toUpperCase().replace(/\s+/g, '');
}

/** تنظیمات سراسری نمایندگی با مقادیر پیش‌فرض امن */
export function getPartnerSettings(): PartnerSettings {
  const s = db.partnerSettings || ({} as Partial<PartnerSettings>);
  return {
    enabled: s.enabled !== false,
    default_commission_rate: normalizeRate(s.default_commission_rate, 10),
    min_payout_amount: Math.max(0, Number(s.min_payout_amount ?? 500000)),
    commission_on_renewals: s.commission_on_renewals !== false,
    auto_approve_commissions: s.auto_approve_commissions !== false,
  };
}

/** نرمال‌سازی نرخ درصد: عددی بین ۰ تا ۱۰۰ */
function normalizeRate(value: unknown, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.min(num, 100);
}

/** تولید کد معرف تصادفی */
function randomCodeSegment(length = 6): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return out;
}

// ------------------------------------------------------------------
// کد معرف
// ------------------------------------------------------------------

export function isReferralCodeTaken(code: string): boolean {
  const normalized = normalizeReferralCode(code);
  if (!normalized) return false;
  return (db.partners || []).some(
    p => normalizeReferralCode(p.referral_code) === normalized
  );
}

/**
 * ساخت کد معرف یکتا و خوانا (حروف بزرگ + رقم). از نام/شناسه کاربر الهام می‌گیرد.
 */
export function generateUniqueReferralCode(seed?: string | number | null): string {
  const prefix = 'KV';
  const seedPart = seed !== undefined && seed !== null && String(seed).trim() !== ''
    ? String(seed).replace(/[^0-9A-Za-z]/g, '').slice(-3).toUpperCase()
    : '';

  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
    const candidate = `${prefix}${seedPart}${randomCodeSegment(attempt < 5 ? 6 : 8)}`;
    if (!isReferralCodeTaken(candidate)) return candidate;
  }

  // Fallback قطعی بر پایه زمان (باز هم یکتایی چک میشود)
  return `${prefix}${Date.now().toString(36).toUpperCase()}`;
}

/**
 * ساخت کد معرف ساده بر پایه ۴ رقم آخر شماره موبایل کاربر.
 * اگر آن ۴ رقم قبلاً برای نماینده دیگری ثبت شده باشد، خودکار به ۵ رقم، ۶ رقم و…
 * تا کل شماره گسترش پیدا میکند و در نهایت یک حرف لاتین به انتها اضافه میشود،
 * تا کد همیشه کوتاه، خوانا و یکتا بماند.
 * اگر کاربر شماره معتبر (حداقل ۴ رقم) نداشته باشد null برمیگردد تا ژنراتور قدیمی جایگزین شود.
 */
export function generateReferralCodeFromMobile(mobile?: string | null): string | null {
  const digits = String(mobile || '').replace(/\D/g, '');
  if (digits.length < 4) return null;

  for (let take = 4; take <= digits.length; take++) {
    const candidate = digits.slice(-take);
    if (!isReferralCodeTaken(candidate)) return candidate;
  }

  const base = digits.slice(-4);
  for (let i = 0; i < 26; i++) {
    const candidate = `${base}${String.fromCharCode(65 + i)}`;
    if (!isReferralCodeTaken(candidate)) return candidate;
  }

  return null;
}

// ------------------------------------------------------------------
// نماینده‌ها
// ------------------------------------------------------------------

export function getPartnerByUserId(userId: number): Partner | undefined {
  return (db.partners || []).find(p => p.user_id === userId);
}

export function getPartnerById(id: number): Partner | undefined {
  return (db.partners || []).find(p => p.id === id);
}

export function getPartnerByCode(code?: string | null): Partner | undefined {
  const normalized = normalizeReferralCode(code);
  if (!normalized) return undefined;
  return (db.partners || []).find(
    p => normalizeReferralCode(p.referral_code) === normalized
  );
}

export function isPartnerActive(partner?: Partner | null): boolean {
  return Boolean(partner && partner.status === 'active');
}

/**
 * دریافت یا ساخت رکورد نماینده برای یک کاربر.
 * اگر کاربری بخش نمایندگی بخواهد، همین متد کد معرف او را می‌سازد.
 */
export function ensurePartnerForUser(
  userId: number,
  options?: {
    custom_commission_rate?: number | null;
    initialStatus?: Partner['status'];
    adminUserId?: number | null;
    /** سند پذیرش قرارداد نمایندگی — فقط در مسیر ثبت درخواست توسط خود کاربر پر می‌شود */
    contract?: {
      version: string;
      accepted_at: string;
      ip?: string | null;
      hash?: string | null;
      snapshot?: string | null;
    } | null;
  }
): PartnerOperationResult<Partner> {
  const user = db.getUserById(userId);
  if (!user) {
    return { success: false, message: 'کاربر یافت نشد.' };
  }

  const targetStatus: Partner['status'] = options?.initialStatus || 'pending';
  const now = new Date().toISOString();

  const existing = getPartnerByUserId(userId);
  if (existing) {
    if (options?.contract) {
      existing.contract_version = options.contract.version;
      existing.contract_accepted_at = options.contract.accepted_at;
      existing.contract_accepted_ip = options.contract.ip ?? null;
      existing.contract_hash = options.contract.hash ?? null;
      existing.contract_snapshot = options.contract.snapshot ?? null;
    }
    if (options?.custom_commission_rate !== undefined) {
      existing.custom_commission_rate =
        options.custom_commission_rate === null
          ? null
          : normalizeRate(options.custom_commission_rate, getPartnerSettings().default_commission_rate);
    }
    if (options?.initialStatus === 'active' && existing.status !== 'active') {
      existing.status = 'active';
      existing.reviewed_at = now;
      existing.reviewed_by = options?.adminUserId ?? null;
      existing.rejection_reason = null;
    } else if (existing.status === 'rejected' && targetStatus === 'pending') {
      existing.status = 'pending';
      existing.applied_at = now;
      existing.rejection_reason = null;
    }
    existing.updated_at = now;
    db.saveToFile();
    const msg =
      existing.status === 'pending'
        ? 'درخواست نمایندگی شما قبلاً ثبت شده و در انتظار تایید مدیریت است.'
        : existing.status === 'active'
          ? 'حساب نمایندگی شما فعال است.'
          : 'اطلاعات نمایندگی به‌روزرسانی شد.';
    return { success: true, message: msg, data: existing };
  }

  const partner: Partner = {
    id: db.allocatePartnerId(),
    user_id: userId,
    referral_code: generateReferralCodeFromMobile(user.mobile) || generateUniqueReferralCode(userId),
    status: targetStatus,
    custom_commission_rate:
      options?.custom_commission_rate === undefined || options.custom_commission_rate === null
        ? null
        : normalizeRate(options.custom_commission_rate, getPartnerSettings().default_commission_rate),
    bank_card_number: null,
    iban: null,
    account_holder: [user.first_name, user.last_name].filter(Boolean).join(' ') || null,
    notes: null,
    applied_at: now,
    contract_version: options?.contract?.version ?? null,
    contract_accepted_at: options?.contract?.accepted_at ?? null,
    contract_accepted_ip: options?.contract?.ip ?? null,
    contract_hash: options?.contract?.hash ?? null,
    contract_snapshot: options?.contract?.snapshot ?? null,
    reviewed_at: targetStatus === 'active' ? now : null,
    reviewed_by: targetStatus === 'active' ? (options?.adminUserId ?? null) : null,
    rejection_reason: null,
    created_at: now,
    updated_at: now,
  };

  db.partners.push(partner);
  db.saveToFile();

  return {
    success: true,
    message:
      targetStatus === 'pending'
        ? 'درخواست نمایندگی شما ثبت و برای تایید مدیریت ارسال شد.'
        : 'نمایندگی با موفقیت فعال شد.',
    data: partner,
  };
}

export function updatePartner(
  partnerId: number,
  changes: Partial<Pick<Partner,
    'status' | 'custom_commission_rate' | 'bank_card_number' | 'iban' | 'account_holder' | 'notes' | 'rejection_reason' | 'reviewed_by'
  >>
): PartnerOperationResult<Partner> {
  const partner = getPartnerById(partnerId);
  if (!partner) {
    return { success: false, message: 'نماینده یافت نشد.' };
  }

  const now = new Date().toISOString();
  if (changes.status && ['pending', 'active', 'inactive', 'suspended', 'rejected'].includes(changes.status)) {
    partner.status = changes.status;
    if (['active', 'rejected'].includes(changes.status)) {
      partner.reviewed_at = now;
      if (changes.reviewed_by !== undefined) partner.reviewed_by = changes.reviewed_by;
      if (changes.status === 'active') partner.rejection_reason = null;
    }
  }
  if (changes.custom_commission_rate !== undefined) {
    partner.custom_commission_rate =
      changes.custom_commission_rate === null
        ? null
        : normalizeRate(changes.custom_commission_rate, getPartnerSettings().default_commission_rate);
  }
  if (changes.bank_card_number !== undefined) partner.bank_card_number = changes.bank_card_number || null;
  if (changes.iban !== undefined) partner.iban = changes.iban || null;
  if (changes.account_holder !== undefined) partner.account_holder = changes.account_holder || null;
  if (changes.notes !== undefined) partner.notes = changes.notes || null;
  if (changes.rejection_reason !== undefined) partner.rejection_reason = changes.rejection_reason || null;

  partner.updated_at = now;
  db.saveToFile();

  return { success: true, message: 'اطلاعات نماینده به‌روزرسانی شد.', data: partner };
}

export function getPendingPartners() {
  return (db.partners || [])
    .filter(p => p.status === 'pending')
    .sort((a, b) => b.id - a.id)
    .map(p => {
      const u = db.getUserById(p.user_id);
      return {
        id: p.id,
        user_id: p.user_id,
        referral_code: p.referral_code,
        applied_at: p.applied_at || p.created_at,
        user_name: u ? [u.first_name, u.last_name].filter(Boolean).join(' ') || `کاربر #${u.id}` : `کاربر #${p.user_id}`,
        user_mobile: u?.mobile || null,
      };
    });
}

export function listPartners(filter?: { status?: Partner['status'] }): Partner[] {
  const items = [...(db.partners || [])];
  // خودترمیمی: نمایندگانی که کاربرشان حذف شده ولی وضعیتشان به‌روز نشده، به «سابق» منتقل می‌شوند
  let healed = false;
  items.forEach(p => { if (healFormerPartner(p)) healed = true; });
  if (healed) db.saveToFile();
  const filtered = filter?.status ? items.filter(p => p.status === filter.status) : items;
  return filtered.sort((a, b) => b.id - a.id);
}

// ------------------------------------------------------------------
// ثبت زیرمجموعه (Referral)
// ------------------------------------------------------------------

/**
 * ثبت کد معرف برای یک کاربر (زیرمجموعه کردن).
 * قواعد: هم‌زمان یک بار، بدون خودمعرفی، نماینده باید فعال باشد و پروفایل ناقص نباشد.
 */
export function registerReferral(
  referredUserId: number,
  referralCode: string
): PartnerOperationResult<Partner> {
  const settings = getPartnerSettings();
  if (!settings.enabled) {
    return { success: false, message: 'سیستم نمایندگی در حال حاضر غیرفعال است.' };
  }

  const normalized = normalizeReferralCode(referralCode);
  if (!normalized) {
    return { success: false, message: 'کد معرف نامعتبر است.' };
  }

  const referredUser = db.getUserById(referredUserId);
  if (!referredUser) {
    return { success: false, message: 'کاربر یافت نشد.' };
  }

  const partner = getPartnerByCode(normalized);
  if (!partner) {
    return { success: false, message: 'کد معرف یافت نشد.' };
  }

  // جلوگیری از خودمعرفی
  if (partner.user_id === referredUserId) {
    return { success: false, message: 'امکان استفاده از کد معرف خودتان وجود ندارد.' };
  }

  if (!isPartnerActive(partner)) {
    return { success: false, message: 'این کد معرف فعال نیست.' };
  }

  // هر کاربر فقط یک بار معرفی می‌شود
  if (referredUser.referredBy) {
    return {
      success: false,
      message: 'برای این کاربر قبلاً کد معرف ثبت شده است.',
    };
  }

  // چرخه معرفی (یک نماینده نتواند زیرمجموعه خودش را معرفی کند) — بررسی زنجیره
  if (wouldCreateReferralCycle(partner.user_id, referredUserId)) {
    return { success: false, message: 'این معرفی باعث ایجاد چرخه معرفی می‌شود و مجاز نیست.' };
  }

  referredUser.referredBy = partner.user_id;
  referredUser.updated_at = new Date().toISOString();
  db.saveToFile();

  return { success: true, message: 'کد معرف با موفقیت ثبت شد.', data: partner };
}

/** اگر کاربر معرفی‌شونده خودش نماینده باشد، ممکن است چرخه ایجاد شود */
function wouldCreateReferralCycle(referrerId: number, targetUserId: number): boolean {
  let cursor: number | null | undefined = referrerId;
  const seen = new Set<number>();
  let hops = 0;

  while (cursor && hops < 25) {
    if (cursor === targetUserId) return true;
    if (seen.has(cursor)) return true;
    seen.add(cursor);
    const u: User | undefined = db.getUserById(cursor);
    cursor = u ? u.referredBy ?? null : null;
    hops++;
  }
  return false;
}

/** لیست زیرمجموعه‌های یک نماینده */
export function getPartnerReferredUsers(partnerUserId: number): User[] {
  return (db.users || []).filter(
    u => Number(u.referredBy) === Number(partnerUserId)
  );
}

// ------------------------------------------------------------------
// محاسبه پورسانت
// ------------------------------------------------------------------

/**
 * تفکیک مبلغ سفارش به «خالص بدون ارزش افزوده» و «ارزش افزوده».
 * اولویت با subtotal سفارش است؛ در نبود آن از breakdown یا نرخ ۱۰٪ استفاده می‌شود.
 */
export function computeOrderNetAmount(order: Order): { net_amount: number; vat_amount: number; gross_amount: number } {
  const gross = Number(order.final_amount ?? order.amount ?? 0);
  const subtotal = Number(order.subtotal ?? 0);
  const breakdownVat = order.breakdown?.vat_amount;

  let net: number;
  if (subtotal > 0) {
    net = subtotal;
  } else if (breakdownVat !== undefined && breakdownVat !== null && gross > 0) {
    net = Math.max(gross - Number(breakdownVat), 0);
  } else {
    net = Math.round(gross / (1 + VAT_RATE));
  }

  const vat = Math.max(gross - net, 0);

  return {
    net_amount: Math.max(Math.round(net), 0),
    vat_amount: Math.max(Math.round(vat), 0),
    gross_amount: Math.max(Math.round(gross), 0),
  };
}

/** نرخ نهایی پورسانت: اولویت نرخ اختصاصی نماینده، در غیر این صورت نرخ پیش‌فرض سراسری */
export function resolveCommissionRate(partner?: Partner | null): number {
  const settings = getPartnerSettings();
  if (partner && partner.custom_commission_rate !== undefined && partner.custom_commission_rate !== null) {
    return normalizeRate(partner.custom_commission_rate, settings.default_commission_rate);
  }
  return settings.default_commission_rate;
}

/** محاسبه مبلغ پورسانت روی مبلغ خالص بدون ارزش افزوده */
export function calculateCommissionAmount(netAmount: number, rate: number): number {
  const safeNet = Math.max(Number(netAmount) || 0, 0);
  const safeRate = Math.min(Math.max(Number(rate) || 0, 0), 100);
  return Math.round((safeNet * safeRate) / 100);
}

/** آیا این سفارش قابل پورسانت‌گیری است؟ */
function isCommissionableOrder(order: Order): boolean {
  const settings = getPartnerSettings();
  if (order.status !== 'paid') return false;
  if (Number(order.final_amount ?? order.amount ?? 0) <= 0) return false;

  const isRenewal = Boolean(
    (order as any).is_renewal ||
    order.order_type === 'renewal' ||
    (order.subscription_id && order.order_type === 'renewal')
  );
  if (isRenewal && !settings.commission_on_renewals) return false;

  return true;
}

// ------------------------------------------------------------------
// ثبت پورسانت
// ------------------------------------------------------------------

export function getCommissionsByPartner(partnerId: number): Commission[] {
  return (db.commissions || [])
    .filter(c => c.partner_id === partnerId)
    .sort((a, b) => b.id - a.id);
}

export function getCommissionByOrderId(orderId: number): Commission | undefined {
  return (db.commissions || []).find(c => c.order_id === orderId);
}

/**
 * پورسانت غنی‌شده برای نمایش: مشخصات زیرمجموعه‌ای که با خریدش پورسانت ساخته شده.
 * هیچ چیزی در دیتابیس تغییر نمی‌کند؛ فقط لایهٔ نمایش/API.
 */
export interface EnrichedCommission extends Commission {
  referred_user_name: string | null;
  referred_user_mobile_masked: string | null;
  referred_user_exists: boolean;
  order_number: string | null;
}

export function enrichCommissions(commissions: Commission[]): EnrichedCommission[] {
  return (commissions || []).map((c) => {
    const referredUser = c.referred_user_id ? db.getUserById(c.referred_user_id) : undefined;
    const order = c.order_id ? (db.orders || []).find(o => o.id === c.order_id) : undefined;

    const fullName = referredUser
      ? [referredUser.first_name, referredUser.last_name].filter(Boolean).join(' ').trim()
      : '';
    const maskedMobile = referredUser?.mobile
      ? `${referredUser.mobile.slice(0, 4)}***${referredUser.mobile.slice(-4)}`
      : null;

    return {
      ...c,
      referred_user_name: referredUser
        ? (fullName || referredUser.mobile || `کاربر #${c.referred_user_id}`)
        : null,
      referred_user_mobile_masked: maskedMobile,
      referred_user_exists: Boolean(referredUser),
      order_number: order?.order_number || null,
    };
  });
}

/**
 * محاسبه و ثبت پورسانت برای یک سفارش پرداخت‌شده.
 * Idempotent: برای هر سفارش حداکثر یک پورسانت ثبت می‌شود.
 * این متد «هرگز throw نمی‌کند» تا در مسیر کال‌بک پرداخت، پرداخت را خراب نکند.
 */
export function recordCommissionForOrder(
  order: Order,
  transaction?: Transaction | null,
  req?: any
): Commission | null {
  try {
    const settings = getPartnerSettings();
    if (!settings.enabled) return null;
    if (!isCommissionableOrder(order)) return null;

    // جلوگیری از ثبت تکراری
    const existing = getCommissionByOrderId(order.id);
    if (existing) return existing;

    const buyer = db.getUserById(order.user_id);
    if (!buyer || !buyer.referredBy) return null;

    const partnerUserId = Number(buyer.referredBy);
    // جلوگیری از خودمعرفی در لحظه محاسبه (دفاع لایه دوم)
    if (partnerUserId === order.user_id) return null;

    const partner = getPartnerByUserId(partnerUserId);
    if (!partner || !isPartnerActive(partner)) return null;

    const { net_amount, vat_amount } = computeOrderNetAmount(order);
    const rate = resolveCommissionRate(partner);
    const amount = calculateCommissionAmount(net_amount, rate);
    if (amount <= 0) return null;

    const now = new Date().toISOString();
    const commission: Commission = {
      id: db.allocateCommissionId(),
      partner_id: partner.id,
      partner_user_id: partner.user_id,
      referred_user_id: order.user_id,
      order_id: order.id,
      transaction_id: transaction?.id ?? null,
      order_amount: Math.round(Number(order.final_amount ?? order.amount ?? 0)),
      net_amount,
      vat_amount,
      commission_rate: rate,
      commission_amount: amount,
      status: settings.auto_approve_commissions ? 'approved' : 'pending',
      payout_id: null,
      description: `پورسانت سفارش ${order.order_number || order.id} - نرخ ${rate}%`,
      created_at: now,
      updated_at: now,
    };

    db.commissions.push(commission);
    db.saveToFile();

    // اطلاع‌رسانی درون‌برنامه‌ای: درآمد جدید از نمایندگی
    try {
      notifyCommissionEarned(commission);
    } catch {
      // پیام نباید مسیر ثبت پورسانت را متوقف کند
    }

    try {
      if (req) {
        logFinancialEvent(req, {
          actionType: 'PARTNER_COMMISSION_RECORDED',
          orderId: order.id,
          transactionId: transaction?.id,
          amount,
          userId: order.user_id,
          actionDescription: `ثبت پورسانت نمایندگی برای سفارش #${order.order_number || order.id}`,
          details: {
            partner_id: partner.id,
            partner_user_id: partner.user_id,
            net_amount,
            vat_amount,
            commission_rate: rate,
            commission_amount: amount,
            status: commission.status,
          },
        });
      }
    } catch {
      // لاگ نباید مسیر پرداخت را متوقف کند
    }

    return commission;
  } catch (err) {
    console.error('[PartnerService] Error recording commission:', err);
    return null;
  }
}

export function updateCommissionStatus(
  commissionId: number,
  status: Commission['status']
): PartnerOperationResult<Commission> {
  const commission = (db.commissions || []).find(c => c.id === commissionId);
  if (!commission) {
    return { success: false, message: 'پورسانت یافت نشد.' };
  }
  if (!['pending', 'approved', 'paid', 'cancelled'].includes(status)) {
    return { success: false, message: 'وضعیت نامعتبر است.' };
  }
  if (commission.status === 'paid' && status !== 'paid') {
    return { success: false, message: 'پورسانت تسویه‌شده قابل تغییر وضعیت نیست.' };
  }

  commission.status = status;
  commission.updated_at = new Date().toISOString();
  db.saveToFile();

  return { success: true, message: 'وضعیت پورسانت به‌روزرسانی شد.', data: commission };
}

// ------------------------------------------------------------------
// تسویه (Payout)
// ------------------------------------------------------------------

export function getPartnerBalance(partnerId: number): {
  pending: number;
  approved: number;
  paid: number;
  payable: number;
} {
  const list = getCommissionsByPartner(partnerId);
  const sum = (status: Commission['status']) =>
    list.filter(c => c.status === status).reduce((acc, c) => acc + Number(c.commission_amount || 0), 0);

  const approved = sum('approved');
  const pending = sum('pending');
  const paid = sum('paid');

  return { pending, approved, paid, payable: approved };
}

/**
 * اطلاعات حساب بانکی نماینده «کامل» تلقی می‌شود وقتی هم شماره کارت و هم شبا ثبت شده باشند.
 * نکته مهم: account_holder در ساخت نماینده از روی نام کاربر پر می‌شود، پس معیار کامل‌بودن نیست.
 */
export function isPartnerBankInfoComplete(
  partner: Pick<Partner, 'bank_card_number' | 'iban'>
): boolean {
  return Boolean(
    String(partner.bank_card_number || '').trim() && String(partner.iban || '').trim()
  );
}

/**
 * ثبت تسویه توسط ادمین. به‌صورت پیش‌فرض پورسانت‌های approved نماینده تسویه می‌شوند.
 */
export function createPayout(
  partnerId: number,
  payload: {
    amount?: number;
    commission_ids?: number[];
    tracking_code?: string | null;
    payment_method?: string | null;
    notes?: string | null;
    status?: Payout['status'];
    created_by?: number | null;
    req?: any;
  } = {}
): PartnerOperationResult<Payout> {
  const partner = getPartnerById(partnerId);
  if (!partner) {
    return { success: false, message: 'نماینده یافت نشد.' };
  }

  // گارد اطلاعات بانکی: بدون شماره کارت و شبا هیچ پرداختی قابل ثبت نیست
  if (!isPartnerBankInfoComplete(partner)) {
    return {
      success: false,
      code: 'BANK_INFO_INCOMPLETE',
      message:
        'امکان ثبت تسویه وجود ندارد: اطلاعات حساب بانکی نماینده کامل نشده است (شماره کارت و شبا الزامی است). نماینده باید از پنل خود، تب «اطلاعات حساب بانکی»، اطلاعات را تکمیل و ذخیره کند.',
    };
  }

  const balance = getPartnerBalance(partnerId);
  const settings = getPartnerSettings();

  let targets: Commission[];
  if (Array.isArray(payload.commission_ids) && payload.commission_ids.length > 0) {
    targets = (db.commissions || []).filter(
      c =>
        payload.commission_ids!.includes(c.id) &&
        c.partner_id === partnerId &&
        PAYABLE_STATUSES.includes(c.status)
    );
    if (targets.length === 0) {
      return { success: false, message: 'هیچ پورسانت قابل تسویه‌ای با شناسه‌های ارسالی یافت نشد.' };
    }
  } else {
    targets = (db.commissions || []).filter(
      c => c.partner_id === partnerId && c.status === 'approved'
    );
    if (targets.length === 0) {
      return { success: false, message: 'پورسانت تاییدشده‌ای برای تسویه وجود ندارد.' };
    }
  }

  const computedAmount = targets.reduce((acc, c) => acc + Number(c.commission_amount || 0), 0);
  const amount = payload.amount !== undefined ? Math.max(0, Math.round(Number(payload.amount))) : computedAmount;

  if (amount <= 0) {
    return { success: false, message: 'مبلغ تسویه باید بزرگ‌تر از صفر باشد.' };
  }

  if (amount < settings.min_payout_amount) {
    return {
      success: false,
      message: `حداقل مبلغ تسویه ${settings.min_payout_amount.toLocaleString('fa-IR')} تومان است.`,
    };
  }

  const now = new Date().toISOString();
  const status: Payout['status'] = payload.status || 'paid';

  const payout: Payout = {
    id: db.allocatePayoutId(),
    partner_id: partner.id,
    partner_user_id: partner.user_id,
    amount,
    status,
    tracking_code: payload.tracking_code ?? null,
    payment_method: payload.payment_method ?? null,
    notes: payload.notes ?? null,
    commission_ids: targets.map(c => c.id),
    // مقصد واریز در همین لحظه قفل می‌شود تا بعداً تغییر شبا، سابقه پرداخت را خراب نکند
    destination_iban: partner.iban || null,
    destination_card_number: partner.bank_card_number || null,
    destination_account_holder: partner.account_holder || null,
    paid_at: status === 'paid' ? now : null,
    created_by: payload.created_by ?? null,
    created_at: now,
    updated_at: now,
  };

  db.payouts.push(payout);

  // اتصال پورسانت‌ها به این تسویه
  targets.forEach(c => {
    if (status === 'paid') {
      c.status = 'paid';
      c.payout_id = payout.id;
    } else if (status === 'pending') {
      c.payout_id = payout.id;
    }
    c.updated_at = now;
  });

  db.saveToFile();

  // اطلاع‌رسانی درون‌برنامه‌ای: تسویه پورسانت انجام شد
  if (status === 'paid') {
    try {
      notifyPayoutPaid(partner.user_id, payout.id, amount);
    } catch {
      // پیام نباید مسیر تسویه را متوقف کند
    }
  }

  try {
    if (payload.req) {
      logFinancialEvent(payload.req, {
        actionType: 'PARTNER_PAYOUT_CREATED',
        amount,
        userId: partner.user_id,
        actionDescription: `ثبت تسویه نمایندگی #${payout.id} برای نماینده #${partner.id}`,
        details: {
          payout_id: payout.id,
          partner_id: partner.id,
          amount,
          status,
          commission_ids: payout.commission_ids,
        },
      });
    }
  } catch {
    // ignore logging failures
  }

  return { success: true, message: 'تسویه با موفقیت ثبت شد.', data: payout };
}

export function getPayoutsByPartner(partnerId: number): Payout[] {
  return (db.payouts || [])
    .filter(p => p.partner_id === partnerId)
    .sort((a, b) => b.id - a.id);
}

export function listPayouts(): Payout[] {
  return [...(db.payouts || [])].sort((a, b) => b.id - a.id);
}

// ------------------------------------------------------------------
// خلاصه وضعیت (برای پنل نماینده و ادمین)
// ------------------------------------------------------------------

export function getPartnerSummary(partnerId: number): PartnerSummary | null {
  const partner = getPartnerById(partnerId);
  if (!partner) return null;

  if (healFormerPartner(partner)) db.saveToFile();

  const commissions = getCommissionsByPartner(partner.id);
  const balance = getPartnerBalance(partner.id);
  const payouts = getPayoutsByPartner(partner.id);

  return {
    partner,
    user: db.getUserById(partner.user_id) || null,
    referred_users_count: getPartnerReferredUsers(partner.user_id).length,
    commissions_count: commissions.length,
    total_commission: commissions
      .filter(c => c.status !== 'cancelled')
      .reduce((acc, c) => acc + Number(c.commission_amount || 0), 0),
    pending_commission: balance.pending,
    approved_commission: balance.approved,
    paid_commission: balance.paid,
    total_paid_out: payouts
      .filter(p => p.status === 'paid')
      .reduce((acc, p) => acc + Number(p.amount || 0), 0),
    available_for_payout: balance.payable,
  };
}
