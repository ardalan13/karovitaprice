import { db, User } from '../db';
import { disableCollaborationReferralCode, sanitizeUserForAffiliate } from './authService';
import { generateRandomAgentReferralCode } from './agentCodeLib';
import { collectManagerCodes } from './managerCodeLib';

/**
 * مجموعه کدهای استفاده‌شده در همه فضاهای نام (کد همکاری، کد معرف نمایندگی،
 * کد مدیر فروش) به‌اضافه تاریخچه کدهای معرف نمایندگی (شامل کاربران حذف‌شده)
 * تا هیچ کد معرفی هرگز تکراری/بازاستفاده نشود.
 */
function collectUsedCodes(excludeUserId?: number): Set<string> {
  const used = new Set<string>();
  for (const u of db.users) {
    if (excludeUserId && u.id === excludeUserId) continue;
    if (u.referral_code) used.add(u.referral_code.toUpperCase());
    if (u.agent_referral_code) used.add(u.agent_referral_code.toUpperCase());
    for (const managerCode of collectManagerCodes(u)) used.add(managerCode);
  }
  for (const code of db.agentReferralCodeHistory || []) {
    const normalized = String(code || '').trim().toUpperCase();
    if (normalized) used.add(normalized);
  }
  return used;
}

/**
 * در زمان تایید نمایندگی (agent) کد معرف نمایندگی تصادفی و یکتا تولید و ثبت
 * می‌کند. کد همکاری در فروش (referral_code) دست‌نخورده می‌ماند. کد تولیدشده
 * در تاریخچه دائمی ثبت می‌شود تا پس از حذف/تغییر کاربر هرگز بازاستفاده نشود.
 */
export function ensureAgentReferralCode(user: User): string {
  // با نماینده/مدیر شدن، کد همکاری در فروش غیرفعال می‌شود اما حذف نمی‌شود.
  const policyChanged = disableCollaborationReferralCode(user);
  if (user.agent_referral_code && user.agent_referral_code.trim()) {
    const existing = user.agent_referral_code.trim().toUpperCase();
    const historyChanged = db.rememberAgentReferralCode(existing);
    if (historyChanged || policyChanged) {
      user.updated_at = new Date().toISOString();
      db.saveToFile();
    }
    return existing;
  }
  const used = collectUsedCodes(user.id);
  if (user.referral_code) used.add(user.referral_code.toUpperCase());
  for (const managerCode of collectManagerCodes(user)) used.add(managerCode);
  const code = generateRandomAgentReferralCode((candidate) => used.has(candidate));
  if (!code) {
    throw new Error(`تولید کد معرف نمایندگی برای کاربر ${user.id} ممکن نشد.`);
  }
  user.agent_referral_code = code;
  user.updated_at = new Date().toISOString();
  db.rememberAgentReferralCode(code);
  db.saveToFile();
  return code;
}

/**
 * تخصیص کد معرف نمایندگی تصادفی به همه نمایندگان/مدیران فعلی که هنوز کد ندارند
 * و ثبت تاریخچه کدهای موجود (برای حفظ یکتایی پس از حذف کاربران).
 */
export function backfillAgentReferralCodes(): { total: number; assigned: number } {
  let historyChanged = false;
  for (const u of db.users) {
    if (u.agent_referral_code && db.rememberAgentReferralCode(u.agent_referral_code)) {
      historyChanged = true;
    }
  }

  const targets = db.users
    .filter(
      (u) =>
        !u.deleted_at &&
        (u.affiliate_role === 'agent' || u.affiliate_role === 'manager') &&
        !u.agent_referral_code
    )
    .sort((a, b) => a.id - b.id);

  if (targets.length === 0) {
    if (historyChanged) db.saveToFile();
    return { total: 0, assigned: 0 };
  }

  const used = collectUsedCodes();
  let assigned = 0;
  for (const user of targets) {
    const code = generateRandomAgentReferralCode((candidate) => used.has(candidate));
    if (!code) continue;
    user.agent_referral_code = code;
    user.updated_at = new Date().toISOString();
    db.rememberAgentReferralCode(code);
    used.add(code);
    assigned++;
  }
  if (assigned > 0 || historyChanged) db.saveToFile();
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
 * همگام‌سازی یک‌باره روابط قدیمی:
 * - اگر نماینده‌ای با کد مدیر فروش ثبت‌نام کرده (agent_referred_by) ولی parent_manager_id ندارد،
 *   به تیم همان مدیر متصل می‌شود.
 * - اگر agent_referred_by با parent_manager_id یکی باشد (انتساب تکراری)، حذف می‌شود.
 */
export function reconcileManagerTeamAttributions(): { linked: number; deduped: number } {
  let linked = 0;
  let deduped = 0;
  let changed = false;
  for (const user of db.users) {
    if (user.deleted_at) continue;
    let userChanged = false;
    const referrerId = Number(user.agent_referred_by || 0);
    const referrer = referrerId ? db.getUserById(referrerId) : undefined;
    if (
      user.affiliate_role === 'agent' &&
      referrer &&
      !referrer.deleted_at &&
      referrer.affiliate_role === 'manager' &&
      !user.parent_manager_id
    ) {
      user.parent_manager_id = referrer.id;
      linked++;
      userChanged = true;
    }
    if (user.parent_manager_id && Number(user.agent_referred_by) === Number(user.parent_manager_id)) {
      user.agent_referred_by = null;
      deduped++;
      userChanged = true;
    }
    if (userChanged) {
      user.updated_at = new Date().toISOString();
      changed = true;
    }
  }
  if (changed) db.saveToFile();
  return { linked, deduped };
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
