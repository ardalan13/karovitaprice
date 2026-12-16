import { db, User } from '../db';
import { normalizeIranMobile, sanitizeUserForAffiliate } from './authService';

/** ارقام موبایل به شکل 09XXXXXXXXX (بدون فاصله/خط تیره) */
function mobileDigits(mobile: string): string {
  return normalizeIranMobile(mobile).replace(/\D/g, '');
}

/**
 * کدهای کاندید معرف نمایندگی برای یک موبایل.
 * قاعده اصلی: ۴ رقم آخر موبایل. در صورت تداخل، به‌صورت ایمن از ۵ رقم به بالا
 * (همچنان از انتهای موبایل) استفاده می‌شود تا کد یکتا بماند.
 */
export function buildAgentReferralCodeCandidates(mobile: string): string[] {
  const digits = mobileDigits(mobile);
  const candidates: string[] = [];
  for (let len = 4; len <= digits.length; len++) {
    candidates.push(digits.slice(-len));
  }
  return candidates;
}

export function pickUniqueAgentReferralCode(
  mobile: string,
  isTaken: (code: string) => boolean
): string | null {
  for (const candidate of buildAgentReferralCodeCandidates(mobile)) {
    if (!isTaken(candidate)) return candidate;
  }
  return null;
}

function collectUsedCodes(excludeUserId?: number): Set<string> {
  const used = new Set<string>();
  for (const u of db.users) {
    if (excludeUserId && u.id === excludeUserId) continue;
    if (u.referral_code) used.add(u.referral_code.toUpperCase());
    if (u.agent_referral_code) used.add(u.agent_referral_code.toUpperCase());
    if (u.sales_manager_code) used.add(u.sales_manager_code.toUpperCase());
  }
  return used;
}

/**
 * در زمان تایید نمایندگی (agent) کد معرف نمایندگی (۴ رقم آخر موبایل) را
 * یکتا تولید و ثبت می‌کند. کد همکاری در فروش (referral_code) دست‌نخورده می‌ماند.
 */
export function ensureAgentReferralCode(user: User): string {
  if (user.agent_referral_code && user.agent_referral_code.trim()) {
    return user.agent_referral_code.trim().toUpperCase();
  }
  const used = collectUsedCodes(user.id);
  if (user.referral_code) used.add(user.referral_code.toUpperCase());
  let code = pickUniqueAgentReferralCode(user.mobile, (candidate) => used.has(candidate));
  if (!code) {
    // حالت بسیار نادر: حتی کل شماره موبایل هم به‌عنوان کد استفاده شده است.
    const base = mobileDigits(user.mobile) || String(user.id);
    for (let i = 1; i <= 999; i++) {
      const candidate = `${base}${i}`;
      if (!used.has(candidate)) {
        code = candidate;
        break;
      }
    }
  }
  if (!code) {
    throw new Error(`تولید کد معرف نمایندگی برای کاربر ${user.id} ممکن نشد.`);
  }
  user.agent_referral_code = code;
  user.updated_at = new Date().toISOString();
  db.saveToFile();
  return code;
}

/**
 * تخصیص کد معرف نمایندگی به همه نمایندگان/مدیران فعلی که هنوز کد ندارند.
 * به‌صورت قطعی و بر اساس ترتیب شناسه کاربر انجام می‌شود تا در تداخل ۴ رقم آخر،
 * کاربر قدیمی‌تر کد کوتاه‌تر را بگیرد.
 */
export function backfillAgentReferralCodes(): { total: number; assigned: number } {
  const targets = db.users
    .filter(
      (u) =>
        !u.deleted_at &&
        (u.affiliate_role === 'agent' || u.affiliate_role === 'manager') &&
        !u.agent_referral_code
    )
    .sort((a, b) => a.id - b.id);

  if (targets.length === 0) return { total: 0, assigned: 0 };

  const used = collectUsedCodes();
  let assigned = 0;
  for (const user of targets) {
    const code = pickUniqueAgentReferralCode(user.mobile, (candidate) => used.has(candidate));
    if (!code) continue;
    user.agent_referral_code = code;
    user.updated_at = new Date().toISOString();
    used.add(code);
    assigned++;
  }
  if (assigned > 0) db.saveToFile();
  return { total: targets.length, assigned };
}

/**
 * مهاجرت یک‌باره: پیش از تفکیک کدها، زیرمجموعه‌های نمایندگان با کد رندوم
 * (کد مشترک) ثبت می‌شدند. این تابع آن‌ها را به رابطه «مشتری نمایندگی» منتقل
 * می‌کند تا خریدهای بعدی مشمول پورسانت نمایندگی شوند.
 * (برای خریدهای گذشته به‌صورت خودکار پورسانتی صادر نمی‌شود.)
 */
export function migrateLegacyAgentAttributions(): { moved: number } {
  if (db.appliedMigrations?.legacy_agent_attributions_v1) return { moved: 0 };
  let moved = 0;
  for (const user of db.users) {
    if (user.deleted_at || !user.referredBy || user.agent_referred_by) continue;
    const referrer = db.users.find((u) => u.id === Number(user.referredBy));
    if (!referrer || referrer.deleted_at) continue;
    if (referrer.affiliate_role !== 'agent' && referrer.affiliate_role !== 'manager') continue;
    user.agent_referred_by = referrer.id;
    user.referredBy = null;
    user.updated_at = new Date().toISOString();
    moved++;
  }
  db.appliedMigrations = { ...(db.appliedMigrations || {}), legacy_agent_attributions_v1: true };
  db.saveToFile();
  return { moved };
}

/**
 * اتصال یک نماینده سطح ۱ به مدیر فروش سطح ۲ (سلسله‌مراتب)
 */
export function assignParentManager(
  agentId: number,
  managerId: number | null
): { ok: true; agent: ReturnType<typeof sanitizeUserForAffiliate> } | { ok: false; status: number; code: string; error: string } {
  const agent = db.getUserById(agentId);
  if (!agent) {
    return { ok: false, status: 404, code: 'AGENT_NOT_FOUND', error: 'نماینده مورد نظر یافت نشد.' };
  }
  if (managerId === null) {
    agent.parent_manager_id = null;
    agent.updated_at = new Date().toISOString();
    db.saveToFile();
    return { ok: true, agent: sanitizeUserForAffiliate(agent) };
  }
  if (agentId === managerId) {
    return { ok: false, status: 400, code: 'SELF_PARENT_FORBIDDEN', error: 'کاربر نمی‌تواند مدیر خودش باشد.' };
  }
  const manager = db.getUserById(managerId);
  if (!manager || (manager.affiliate_role !== 'manager' && manager.role !== 'admin')) {
    return { ok: false, status: 400, code: 'INVALID_MANAGER', error: 'کاربر انتخاب‌شده دارای سطح مدیر فروش نیست.' };
  }
  agent.parent_manager_id = managerId;
  agent.updated_at = new Date().toISOString();
  db.saveToFile();
  return { ok: true, agent: sanitizeUserForAffiliate(agent) };
}

/**
 * دریافت لیست نمایندگان زیرمجموعه یک مدیر فروش
 */
export function getManagerTeam(managerId: number) {
  const agents = db.users.filter(
    u => !u.deleted_at && u.parent_manager_id === managerId && (u.affiliate_role === 'agent' || u.affiliate_role === 'manager')
  );
  return agents.map(agent => {
    const sales = db.affiliateSales.filter(s => s.agent_id === agent.id);
    const verifiedSales = sales.filter(s => s.status === 'verified');
    const verifiedPhones = new Set(verifiedSales.map(s => s.customer_mobile));
    const totalAmount = verifiedSales.reduce((sum, s) => sum + (Number(s.invoice_amount) || 0), 0);
    const managerCommission = db.walletTransactions
      .filter(t => t.type === 'MANAGER_COMMISSION' && t.user_id === managerId && t.source_agent_id === agent.id)
      .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    return {
      ...sanitizeUserForAffiliate(agent),
      total_referrals: sales.length,
      verified_customers_count: verifiedPhones.size,
      verified_sales_amount: totalAmount,
      manager_commission_earned: managerCommission,
    };
  });
}
