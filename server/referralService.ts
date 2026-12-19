import { db, User } from './db';
import { collectManagerCodes, matchesManagerCode } from './affiliate/managerCodeLib';
import { getEffectiveAffiliateRole, disableCollaborationReferralCode, isCollaborationReferralCodeDisabled } from './affiliate/authService';
import { planReferralLink } from './affiliate/referralLinkPolicy';
import { attributePaidOrderToAgent } from './affiliate/onlineAttribution';

// ============================================================================
// REFERRAL SERVICE (ماژول معرفی — فاز اول: بدون پورسانت، بدون قرارداد، بدون تاییدیه)
// هر کاربر یک کد معرف دارد؛ این ماژول فقط کد/لینک/لیست معرفی‌شده‌ها را نگه می‌دارد.
// ============================================================================

export type ReferralUserRow = {
  id: number;
  first_name: string | null;
  last_name: string | null;
  mobile_masked: string | null;
  paid_orders_count: number;
  purchased: boolean;
  created_at: string;
};

const CODE_LENGTH = 6;
const CODE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

export function normalizeReferralCode(input?: string | null): string {
  return String(input || '')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim()
    .slice(0, 16);
}

function existingCodes(): Set<string> {
  const used = new Set<string>();
  for (const u of db.users) {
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

export function generateReferralCode(): string {
  const used = existingCodes();
  for (let attempt = 0; attempt < 500; attempt++) {
    let code = '';
    for (let i = 0; i < CODE_LENGTH; i++) {
      code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    }
    if (!used.has(code)) return code;
  }
  return 'REF' + Date.now().toString(36).toUpperCase().slice(0, 8);
}

/** کد معرف کاربر را تولید می‌کند در صورتی که نداشته باشد (برای همه کاربران) */
export function ensureReferralCode(userId: number): string {
  const user = db.getUserById(userId);
  if (!user) return '';
  if (user.referral_code) return user.referral_code;
  const code = generateReferralCode();
  user.referral_code = code;
  user.updated_at = new Date().toISOString();
  db.saveToFile();
  return code;
}

export function getUserByReferralCode(input?: string | null): User | undefined {
  const normalized = normalizeReferralCode(input);
  if (!normalized) return undefined;
  return db.users.find(
    u =>
      !u.deleted_at &&
      u.referral_code &&
      u.referral_code.toUpperCase() === normalized &&
      !isCollaborationReferralCodeDisabled(u)
  );
}

export function getUserByAgentReferralCode(input?: string | null): User | undefined {
  const normalized = normalizeReferralCode(input);
  if (!normalized) return undefined;
  return db.users.find(
    (u) =>
      !u.deleted_at &&
      ((u.agent_referral_code && u.agent_referral_code.toUpperCase() === normalized) || matchesManagerCode(u, normalized))
  );
}

export type ReferralCodeKind = 'affiliate' | 'agent' | 'sales_manager';

export type ResolvedReferralCode =
  | { ok: true; kind: ReferralCodeKind; user: User }
  | { ok: false; reason: 'invalid' | 'not_found' | 'ambiguous' | 'inactive'; message: string };

/**
 * تشخیص نوع کد معرف واردشده (همکاری در فروش یا نمایندگی).
 * دو فضای نام جدا هستند اما برای جلوگیری از ابهام، تکراری بودن کد بین چند کاربر
 * صریحاً به‌عنوان «کد مبهم» رد می‌شود.
 */
export function resolveReferralCode(input?: string | null): ResolvedReferralCode {
  const normalized = normalizeReferralCode(input);
  if (!normalized) {
    return { ok: false, reason: 'invalid', message: 'کد معرف نامعتبر است.' };
  }

  const activeMatches = new Map<number, { user: User; kinds: ReferralCodeKind[]; collab: boolean; agent: boolean; manager: boolean }>();
  const disabledCollabMatches: User[] = [];

  for (const u of db.users) {
    if (u.deleted_at) continue;
    const collabRaw = u.referral_code ? normalizeReferralCode(u.referral_code) : '';
    const agentRaw = u.agent_referral_code ? normalizeReferralCode(u.agent_referral_code) : '';
    const collabMatch = Boolean(collabRaw && collabRaw === normalized);
    const agentMatch = Boolean(agentRaw && agentRaw === normalized);
    const managerMatch = matchesManagerCode(u, normalized);
    if (!collabMatch && !agentMatch && !managerMatch) continue;

    const collabActive = collabMatch && !isCollaborationReferralCodeDisabled(u);
    if (collabMatch && !collabActive && !agentMatch && !managerMatch) {
      disabledCollabMatches.push(u);
      continue;
    }

    const entry = activeMatches.get(u.id) || { user: u, kinds: [], collab: false, agent: false, manager: false };
    if (collabActive) { entry.collab = true; entry.kinds.push('affiliate'); }
    if (agentMatch) { entry.agent = true; entry.kinds.push('agent'); }
    if (managerMatch) { entry.manager = true; entry.kinds.push('sales_manager'); }
    activeMatches.set(u.id, entry);
  }

  if (activeMatches.size === 0) {
    if (disabledCollabMatches.length > 0) {
      return {
        ok: false,
        reason: 'inactive',
        message: 'این کد همکاری در فروش غیرفعال است؛ لطفاً از کد معرف نمایندگی یا مدیر فروش استفاده کنید.',
      };
    }
    return { ok: false, reason: 'not_found', message: 'کد معرف یافت نشد.' };
  }

  if (activeMatches.size > 1) {
    return {
      ok: false,
      reason: 'ambiguous',
      message: 'این کد معرف بین چند کاربر مشترک است؛ لطفاً با پشتیبانی تماس بگیرید.',
    };
  }

  const only = activeMatches.values().next().value;
  if (!only) return { ok: false, reason: 'not_found', message: 'کد معرف یافت نشد.' };

  const role = only.user.affiliate_role;
  let kind: ReferralCodeKind = 'affiliate';
  if ((role === 'manager' || only.user.role === 'admin') && (only.manager || only.agent)) {
    kind = 'sales_manager';
  } else if (only.agent) {
    kind = 'agent';
  } else if (only.manager) {
    kind = 'sales_manager';
  } else if (only.collab) {
    kind = 'affiliate';
  }
  return { ok: true, kind, user: only.user };
}

export function getReferredUsers(referrerId: number): User[] {
  return (db.users || []).filter(u => Number(u.referredBy) === Number(referrerId) && !u.deleted_at);
}

function paidOrdersCount(userId: number): number {
  return (db.orders || []).filter(o => o.user_id === userId && o.status === 'paid').length;
}

export function countReferredPaidOrders(referrerId: number): number {
  return getReferredUsers(referrerId).reduce((sum, u) => sum + paidOrdersCount(u.id), 0);
}

export function maskMobile(mobile: string | null | undefined): string | null {
  if (!mobile) return null;
  return `${mobile.slice(0, 4)}***${mobile.slice(-4)}`;
}

export function referralUserRow(u: User): ReferralUserRow {
  const count = paidOrdersCount(u.id);
  return {
    id: u.id,
    first_name: u.first_name,
    last_name: u.last_name,
    mobile_masked: maskMobile(u.mobile),
    paid_orders_count: count,
    purchased: count > 0,
    created_at: u.created_at,
  };
}

export function getReferralLink(code?: string | null): string | null {
  const normalized = normalizeReferralCode(code);
  if (!normalized) return null;
  const base = (process.env.APP_URL || 'https://app.karovita.ir').replace(/\/+$/, '');
  return `${base}/?ref=${normalized}`;
}

/** لینک دعوت اختصاصی نمایندگی (با کد نمایندگی، نه کد همکاری در فروش) */
export function getAgentReferralLink(code?: string | null): string | null {
  return getReferralLink(code);
}

// ============================================================================
// جزئیات همکار برای پنل ادمین (دکمه «جزئیات» کنار هر ردیف)
// ============================================================================

export type ColleaguePurchase = {
  order_id: number;
  order_number: string;
  amount: number;
  status: string;
  order_type: string | null;
  description: string | null;
  created_at: string;
  /** عنوان اشتراکی که با این پرداخت فعال شده (همان «اکانت خریداری‌شده») */
  account_title: string | null;
  /** نام پکیج در صورتی که سفارش مستقیم به پکیج گره خورده باشد */
  package_name: string | null;
  expires_at: string | null;
};

export type ColleagueReferred = {
  id: number;
  display_name: string;
  mobile_masked: string | null;
  company_name: string | null;
  created_at: string;
  paid_orders_count: number;
  purchased: boolean;
  purchases: ColleaguePurchase[];
};

export type ColleagueDetails = {
  colleague: {
    id: number;
    display_name: string;
    display_mobile: string | null;
    referral_code: string | null;
    created_at: string;
  };
  referred_count: number;
  purchased_count: number;
  referred: ColleagueReferred[];
};

function displayNameOf(u: User): string {
  return (
    [u.first_name, u.last_name].filter(Boolean).join(' ').trim() ||
    (u as any).name ||
    `کاربر #${u.id}`
  );
}

function companyNameOf(userId: number): string | null {
  const company = (db.companies || []).find(c => Number(c.user_id) === Number(userId) && !c.deleted_at);
  return company?.name || null;
}

/** خریدهای یک کاربر: سفارش‌های پرداخت‌شده به‌همراه اشتراک/پکیجی که فعال کرده‌اند */
function purchasesOf(userId: number): ColleaguePurchase[] {
  const orders = (db.orders || [])
    .filter(o => Number(o.user_id) === Number(userId) && o.status === 'paid')
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));

  return orders.map(o => {
    const sub = (db.subscriptions || []).find(s => Number(s.order_id) === Number(o.id));
    const pkg = o.package_id ? db.getPackageById(Number(o.package_id)) : undefined;
    return {
      order_id: o.id,
      order_number: o.order_number || `#${o.id}`,
      amount: Number(o.final_amount ?? o.amount ?? 0),
      status: o.status || 'paid',
      order_type: o.order_type || null,
      description: o.description || null,
      created_at: o.created_at || '',
      account_title: sub?.title || null,
      package_name: pkg?.name || null,
      expires_at: sub?.expires_at || null,
    };
  });
}

/** جزئیات کامل یک همکار: فهرست معرفی‌شده‌ها و خریدهای هرکدام */

export function getReferralSummary(userId: number) {
  const user = db.getUserById(userId);
  const codeDisabled = user ? isCollaborationReferralCodeDisabled(user) : false;
  const code = user
    ? codeDisabled
      ? (user.referral_code || '')
      : ensureReferralCode(userId)
    : '';
  const referred = user ? getReferredUsers(userId) : [];
  const rows = referred.map(referralUserRow);
  return {
    referral_code: code || null,
    referral_link: codeDisabled ? null : getReferralLink(code),
    referral_code_active: !codeDisabled,
    referral_code_disabled_at:
      user?.referral_code_disabled_at ||
      (codeDisabled ? user?.affiliate_approved_at || null : null),
    referred_count: rows.length,
    purchased_count: rows.filter(r => r.purchased).length,
    referred_users: rows,
  };
}

/**
 * ثبت غیرفعال‌بودن کد همکاری در فروش برای نمایندگان/مدیران فعلی (اجرای یک‌باره در استارتاپ).
 * کدها حذف نمی‌شوند و فقط وضعیت غیرفعال ثبت می‌شود.
 */
export function backfillCollaborationReferralCodeDeactivation(): { deactivated: number } {
  let deactivated = 0;
  for (const user of db.users) {
    if (user.deleted_at) continue;
    if (user.affiliate_role !== 'agent' && user.affiliate_role !== 'manager') continue;
    if (disableCollaborationReferralCode(user)) deactivated++;
  }
  if (deactivated > 0) db.saveToFile();
  return { deactivated };
}

/** جزئیات کامل یک همکار برای پنل ادمین: لیست معرفی‌شده‌ها با وضعیت خرید و پلن */
export function getColleagueDetails(referrerId: number) {
  const summary = getReferralSummary(referrerId);
  const user = db.getUserById(referrerId);
  if (!user) return null;
  
  // برای هر معرفی‌شده، اطلاعات اشتراک/سفارش خریداری شده را هم بیابیم
  const details = summary.referred_users.map(refUser => {
    const orders = (db.orders || []).filter(o => o.user_id === refUser.id && o.status === 'paid');
    const subscriptions = (db.subscriptions || []).filter(s => s.user_id === refUser.id && s.status === 'active');
    const plans = [...new Set([
      ...orders.map(o => o.plan_name || o.plan_id || 'نامشخص'),
      ...subscriptions.map(s => s.plan_name || s.plan_id || 'نامشخص')
    ])].filter(Boolean);
    
    return {
      ...refUser,
      plans,
      order_count: orders.length,
      subscription_count: subscriptions.length,
    };
  });
  
  return {
    colleague: {
      id: user.id,
      display_name: [user.first_name, user.last_name].filter(Boolean).join(' ').trim() || `کاربر #${user.id}`,
      display_mobile: user.mobile || null,
      referral_code: summary.referral_code,
      referral_link: summary.referral_link,
      referral_code_active: summary.referral_code_active,
      referral_code_disabled_at: summary.referral_code_disabled_at,
    },
    summary: {
      referred_count: summary.referred_count,
      purchased_count: summary.purchased_count,
    },
    referred_details: details,
  };
}

export type RegisterReferralResult = {
  success: boolean;
  message: string;
  data?: {
    user_id: number;
    referral_code: string | null;
    agent_referral_code: string | null;
    kind: ReferralCodeKind;
  };
};

/** ثبت کد معرف برای کاربر جدید (فقط یک‌بار، بدون خودمعرفی و بدون چرخه) */
export function registerReferral(referredUserId: number, referralCode: string): RegisterReferralResult {
  const resolved = resolveReferralCode(referralCode);
  if (!resolved.ok) {
    return { success: false, message: resolved.message };
  }

  const referredUser = db.getUserById(referredUserId);
  if (!referredUser || referredUser.deleted_at) {
    return { success: false, message: 'کاربر یافت نشد.' };
  }

  const referrer = resolved.user;
  const plan = planReferralLink(
    {
      id: referrer.id,
      effective_role: getEffectiveAffiliateRole(referrer),
    },
    {
      id: referredUser.id,
      effective_role: getEffectiveAffiliateRole(referredUser),
      referredBy: referredUser.referredBy,
      agent_referred_by: referredUser.agent_referred_by,
      parent_manager_id: referredUser.parent_manager_id,
    }
  );
  if (!plan.ok) {
    return { success: false, message: plan.message };
  }

  if (plan.updates.agent_referred_by !== undefined) referredUser.agent_referred_by = plan.updates.agent_referred_by;
  if (plan.updates.referredBy !== undefined) referredUser.referredBy = plan.updates.referredBy;
  if (plan.updates.parent_manager_id !== undefined) referredUser.parent_manager_id = plan.updates.parent_manager_id;
  referredUser.updated_at = new Date().toISOString();
  db.saveToFile();

  if (plan.relation === 'direct_customer') {
    const paidOrderIds = db.orders
      .filter((o) => !o.deleted_at && Number(o.user_id) === referredUser.id && o.status === 'paid')
      .sort((a, b) => {
        const ta = new Date(a.created_at || 0).getTime();
        const tb = new Date(b.created_at || 0).getTime();
        return ta - tb || Number(a.id) - Number(b.id);
      })
      .map((o) => Number(o.id));
    for (const orderId of paidOrderIds) {
      try {
        attributePaidOrderToAgent(orderId);
      } catch (err: any) {
        console.warn('[REFERRAL PAID ORDER REPLAY WARNING]', orderId, err?.message || err);
      }
    }
  }

  return {
    success: true,
    message: plan.message,
    data: {
      user_id: referrer.id,
      referral_code: referrer.referral_code || null,
      agent_referral_code: referrer.agent_referral_code || null,
      kind: resolved.kind,
    },
  };
}

export type ColleagueRow = {
  id: number;
  display_name: string;
  display_mobile: string | null;
  referral_code: string | null;
  referred_users_count: number;
  purchased_referrals_count: number;
  created_at: string;
};

/** لیست همکاران برای پنل ادمین: فقط همکارانی که کاربر معرفی‌شده یا خرید دارند */
export function listColleagues(query?: string): ColleagueRow[] {
  const q = String(query || '').trim().toLowerCase();
  const rows: ColleagueRow[] = (db.users || [])
    .filter(u => !u.deleted_at)
    .map(u => {
      const referred = getReferredUsers(u.id);
      const purchased = referred.filter(r => paidOrdersCount(r.id) > 0).length;
      return {
        id: u.id,
        display_name:
          [u.first_name, u.last_name].filter(Boolean).join(' ').trim() ||
          (u as any).name ||
          `کاربر #${u.id}`,
        display_mobile: u.mobile || null,
        referral_code: u.referral_code || null,
        referred_users_count: referred.length,
        purchased_referrals_count: purchased,
        created_at: u.created_at,
      } as ColleagueRow;
    })
    .filter(r => r.referred_users_count > 0 || r.purchased_referrals_count > 0)
    .filter(r => {
      if (!q) return true;
      return (
        String(r.display_name || '').toLowerCase().includes(q) ||
        String(r.display_mobile || '').includes(q) ||
        String(r.referral_code || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => b.referred_users_count - a.referred_users_count || b.id - a.id);

  return rows;
}
