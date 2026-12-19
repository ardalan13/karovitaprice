import { db, User } from '../db';
import { ensureAgentReferralCode } from './hierarchyService';
import {
  collectManagerCodes,
  matchesManagerCode,
  normalizeManagerCodeList,
  normalizeSalesManagerCode,
} from './managerCodeLib';

/**
 * کد مدیر فروش اکنون با کد معرف نمایندگی (agent_referral_code) یکپارچه است.
 * sales_manager_code آینه‌ی همان کد است و کدهای قدیمی در legacy_sales_manager_codes
 * نگهداری می‌شوند تا لینک‌های قبلی همچنان کار کنند.
 */

export function salesManagerCanonicalCode(user?: User | null): string | null {
  if (!user) return null;
  const canonical = normalizeSalesManagerCode(user.agent_referral_code) || normalizeSalesManagerCode(user.sales_manager_code);
  return canonical || null;
}

export function isActiveSalesManager(user: User | undefined): boolean {
  if (!user || user.deleted_at) return false;
  if (user.affiliate_role !== 'manager') return false;
  if (user.is_active === false) return false;
  if (user.status === 'inactive') return false;
  return true;
}

/**
 * یکپارچه‌سازی و ثبت کد مدیر فروش (idempotent):
 * - اگر agent_referral_code ندارد ولی sales_manager_code قدیمی دارد، همان را به‌عنوان کد اصلی می‌پذیرد.
 * - در غیر این صورت ensureAgentReferralCode کد می‌سازد.
 * - sales_manager_code را با کد اصلی آینه می‌کند و کدهای قدیمی متفاوت را در legacy حفظ می‌کند.
 */
export function ensureSalesManagerCode(user: User): string {
  const previousSales = normalizeSalesManagerCode(user.sales_manager_code);
  const previousAgent = normalizeSalesManagerCode(user.agent_referral_code);
  const aliasesBefore = normalizeManagerCodeList(user.legacy_sales_manager_codes);
  let changed = false;

  if (user.agent_referral_code && previousAgent && user.agent_referral_code !== previousAgent) {
    user.agent_referral_code = previousAgent;
    changed = true;
  }
  if (!previousAgent && previousSales) {
    user.agent_referral_code = previousSales;
    changed = true;
  }

  const canonical = normalizeSalesManagerCode(ensureAgentReferralCode(user));
  if (user.agent_referral_code !== canonical) {
    user.agent_referral_code = canonical;
    changed = true;
  }

  const nextAliases = normalizeManagerCodeList([
    ...aliasesBefore,
    ...(previousSales && previousSales !== canonical ? [previousSales] : []),
  ]).filter((c) => c !== canonical);
  const currentAliases = normalizeManagerCodeList(user.legacy_sales_manager_codes);
  if (nextAliases.join(',') !== currentAliases.join(',')) {
    user.legacy_sales_manager_codes = nextAliases.length ? nextAliases : null;
    changed = true;
  }

  if (normalizeSalesManagerCode(user.sales_manager_code) !== canonical) {
    user.sales_manager_code = canonical;
    changed = true;
  }

  let historyChanged = false;
  for (const code of collectManagerCodes(user)) {
    if (db.rememberAgentReferralCode(code)) historyChanged = true;
  }
  if (changed || historyChanged) {
    user.updated_at = new Date().toISOString();
    db.saveToFile();
  }
  return canonical;
}

/**
 * یکپارچه‌سازی کد همه مدیران فروش (اجرای یک‌باره در استارتاپ، idempotent).
 */
export function backfillSalesManagerCodes(): { total: number; assigned: number; aliases: number } {
  const targets = db.users
    .filter((u) => !u.deleted_at && (u.affiliate_role === 'manager' || u.role === 'admin') && (u.agent_referral_code || u.sales_manager_code || (u.affiliate_role === 'manager')))
    .sort((a, b) => a.id - b.id);
  if (targets.length === 0) return { total: 0, assigned: 0, aliases: 0 };

  let assigned = 0;
  let aliases = 0;
  for (const user of targets) {
    const hadAgent = normalizeSalesManagerCode(user.agent_referral_code);
    const hadSales = normalizeSalesManagerCode(user.sales_manager_code);
    const canonical = ensureSalesManagerCode(user);
    if (!hadAgent && !hadSales) assigned++;
    if (hadSales && hadSales !== canonical) aliases++;
  }
  return { total: targets.length, assigned, aliases };
}

export interface SalesManagerLookupOk { ok: true; manager: User; }
export interface SalesManagerLookupFail { ok: false; status: number; code: string; error: string; }

/**
 * اعتبارسنجی کد مدیر فروش (کد یکپارچه یا کد قدیمی/alias) در فرم درخواست نمایندگی.
 */
export function findActiveSalesManagerByCode(rawCode: string, applicantId: number): SalesManagerLookupOk | SalesManagerLookupFail {
  const code = normalizeSalesManagerCode(rawCode);
  if (!code) {
    return { ok: false, status: 400, code: 'INVALID_SALES_MANAGER_CODE', error: 'کد معرف مدیر فروش معتبر نیست.' };
  }
  const matches = db.users.filter((u) => !u.deleted_at && matchesManagerCode(u, code));
  const activeMatches = matches.filter((u) => isActiveSalesManager(u));
  if (activeMatches.length > 1) {
    return {
      ok: false,
      status: 409,
      code: 'AMBIGUOUS_SALES_MANAGER_CODE',
      error: 'این کد بین چند مدیر فروش مشترک است؛ لطفاً با پشتیبانی تماس بگیرید.',
    };
  }
  const manager = activeMatches[0];
  if (!manager) {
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
    sales_manager_code: salesManagerCanonicalCode(manager),
  };
}
