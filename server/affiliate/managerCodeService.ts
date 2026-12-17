import { db, User } from '../db';
import {
  buildSalesManagerCodeCandidates,
  normalizeSalesManagerCode,
  isValidSalesManagerCodeShape,
} from './managerCodeLib';

/**
 * کد معرف اختصاصی جذب نماینده برای مدیران فروش (سطح ۲).
 * - کاملاً مجزا از کد همکاری در فروش (referral_code) و کد معرف نمایندگی (agent_referral_code)
 * - از نام انگلیسی مدیر فروش تولید می‌شود و حداکثر ۵ کاراکتر است (مثلاً «علی رضایی» → ALIRZ)
 * - در صورت تداخل، پسوند عددی اضافه می‌شود تا یکتا بماند.
 * منطق خالص تولید کد در managerCodeLib.ts است (قابل تست واحد).
 */

function collectUsedSalesManagerCodes(excludeUserId?: number): Set<string> {
  const used = new Set<string>();
  for (const u of db.users) {
    if (u.referral_code) used.add(u.referral_code.toUpperCase());
    if (u.agent_referral_code) used.add(u.agent_referral_code.toUpperCase());
    if (excludeUserId && u.id === excludeUserId) continue;
    const smc = normalizeSalesManagerCode(u.sales_manager_code);
    if (smc) used.add(smc);
  }
  for (const code of db.agentReferralCodeHistory || []) {
    const normalized = String(code || '').trim().toUpperCase();
    if (normalized) used.add(normalized);
  }
  return used;
}

export function isActiveSalesManager(user: User | undefined): boolean {
  if (!user || user.deleted_at) return false;
  if (user.affiliate_role !== 'manager') return false;
  if (user.is_active === false) return false;
  if (user.status === 'inactive') return false;
  return true;
}

/**
 * تولید و ثبت کد معرف اختصاصی جذب نماینده برای یک مدیر فروش (idempotent).
 */
export function ensureSalesManagerCode(user: User): string {
  const existing = normalizeSalesManagerCode(user.sales_manager_code);
  if (existing && isValidSalesManagerCodeShape(existing)) {
    if (user.sales_manager_code !== existing) {
      user.sales_manager_code = existing;
      user.updated_at = new Date().toISOString();
      db.saveToFile();
    }
    return existing;
  }
  const fullName = [user.first_name, user.last_name].filter(Boolean).join(' ') || user.name || '';
  const used = collectUsedSalesManagerCodes(user.id);
  let code: string | null = null;
  for (const candidate of buildSalesManagerCodeCandidates(fullName, user.id)) {
    if (!used.has(candidate)) { code = candidate; break; }
  }
  if (!code) throw new Error(`تولید کد معرف مدیر فروش برای کاربر ${user.id} ممکن نشد.`);
  user.sales_manager_code = code;
  user.updated_at = new Date().toISOString();
  db.saveToFile();
  return code;
}

/**
 * تخصیص کد به همه مدیران فروش فعلی که هنوز کد ندارند (اجرای یک‌باره در استارتاپ).
 */
export function backfillSalesManagerCodes(): { total: number; assigned: number } {
  const targets = db.users
    .filter(
      (u) =>
        !u.deleted_at &&
        u.affiliate_role === 'manager' &&
        !isValidSalesManagerCodeShape(u.sales_manager_code)
    )
    .sort((a, b) => a.id - b.id);
  if (targets.length === 0) return { total: 0, assigned: 0 };

  const used = collectUsedSalesManagerCodes();
  let assigned = 0;
  for (const user of targets) {
    const fullName = [user.first_name, user.last_name].filter(Boolean).join(' ') || user.name || '';
    let code: string | null = null;
    for (const candidate of buildSalesManagerCodeCandidates(fullName, user.id)) {
      if (!used.has(candidate)) { code = candidate; break; }
    }
    if (!code) continue;
    user.sales_manager_code = code;
    user.updated_at = new Date().toISOString();
    used.add(code);
    assigned++;
  }
  if (assigned > 0) db.saveToFile();
  return { total: targets.length, assigned };
}

export interface SalesManagerLookupOk { ok: true; manager: User; }
export interface SalesManagerLookupFail { ok: false; status: number; code: string; error: string; }

/**
 * اعتبارسنجی کد معرف مدیر فروش واردشده در فرم درخواست نمایندگی.
 */
export function findActiveSalesManagerByCode(rawCode: string, applicantId: number): SalesManagerLookupOk | SalesManagerLookupFail {
  const code = normalizeSalesManagerCode(rawCode);
  if (!code) {
    return { ok: false, status: 400, code: 'INVALID_SALES_MANAGER_CODE', error: 'کد معرف مدیر فروش معتبر نیست.' };
  }
  const manager = db.users.find(
    (u) => !u.deleted_at && normalizeSalesManagerCode(u.sales_manager_code) === code
  );
  if (!manager || !isActiveSalesManager(manager)) {
    return { ok: false, status: 400, code: 'INVALID_SALES_MANAGER_CODE', error: 'کد معرف مدیر فروش معتبر نیست.' };
  }
  if (manager.id === applicantId) {
    return { ok: false, status: 400, code: 'SELF_SALES_MANAGER_FORBIDDEN', error: 'نمی‌توانید کد معرف خودتان را وارد کنید.' };
  }
  return { ok: true, manager };
}

export function salesManagerPublicSummary(manager: User) {
  return {
    id: manager.id,
    full_name: [manager.first_name, manager.last_name].filter(Boolean).join(' ') || manager.name || manager.mobile,
    sales_manager_code: manager.sales_manager_code || null,
  };
}
