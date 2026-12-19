import { Order, Subscription, User } from '../db';
import { db } from '../db';
import { getEffectiveAffiliateRole, normalizeIranMobile, sanitizeUserForAffiliate } from './authService';

/* ============================================================================
   «اطلاعات کامل نماینده زیرمجموعه» برای مدیر فروش (تیم من)
   - یک Endpoint اختصاصی: GET /api/affiliate/manager/team/:agentId/full-info
   - دسترسی: فقط مدیر فروشِ همان تیم (parent_manager_id) یا ادمین
   - یک بار پیمایش آرایه‌ها + Map → بدون N+1
   - اشتراک رایگان (Trial ۵ روزه) هم در خروجی هست (فیلتر amount > 0 نداریم)
   - هیچ فیلد حساسی (رمز، توکن، اطلاعات ERP شرکت) برگردانده نمی‌شود
   ========================================================================== */

export interface ManagerTeamAgentFullInfo {
  agent: Record<string, unknown>;
  company: Record<string, unknown> | null;
  stats: {
    customers_count: number;
    paying_customers_count: number;
    total_referrals: number;
    verified_sales_count: number;
    verified_sales_amount: number;
    pending_sales_count: number;
    subscriptions_total: number;
    subscriptions_active: number;
    subscriptions_trial: number;
    manager_commission_earned: number;
  };
  customers: Array<{
    key: string;
    user_id: number | null;
    name: string | null;
    mobile: string;
    is_platform_user: boolean;
    registered_at: string | null;
    purchases_count: number;
    paid_purchases_count: number;
    total_paid_amount: number;
    subscriptions: Array<{
      id: number;
      title: string;
      package_name: string | null;
      source: string | null;
      is_free: boolean;
      status: string | null;
      is_active: boolean | null;
      starts_at: string | null;
      expires_at: string | null;
      created_at: string | null;
      order_id: number | null;
      order_number: string | null;
      order_status: string | null;
      amount: number;
    }>;
    purchases: Array<{
      kind: 'order' | 'sale';
      id: number;
      date: string | null;
      title: string;
      amount: number;
      status: string;
      source: string | null;
      invoice_ref: string | null;
    }>;
  }>;
}

function fullNameOf(user: User): string {
  return [user.first_name, user.last_name].filter(Boolean).join(' ').trim() || user.name || user.mobile;
}

export function getManagerTeamAgentFullInfo(
  managerId: number,
  agentId: number
): { ok: true; info: ManagerTeamAgentFullInfo } | { ok: false; status: number; code: string; error: string } {
  const manager = db.getUserById(managerId);
  const agent = db.getUserById(agentId);
  if (!agent || agent.deleted_at) {
    return { ok: false, status: 404, code: 'AGENT_NOT_FOUND', error: 'نماینده مورد نظر یافت نشد.' };
  }
  const isAdmin = manager?.role === 'admin';
  if (!isAdmin && Number(agent.parent_manager_id || 0) !== Number(managerId)) {
    return { ok: false, status: 403, code: 'AGENT_NOT_IN_TEAM', error: 'این نماینده زیرمجموعه شما نیست.' };
  }

  /* ---------- ایندکس‌های یک‌باره (بدون N+1) ---------- */
  const usersByMobile = new Map<string, User>();
  for (const u of db.users) {
    if (u.deleted_at) continue;
    const m = normalizeIranMobile(u.mobile);
    if (m && !usersByMobile.has(m)) usersByMobile.set(m, u);
  }

  const ordersByUser = new Map<number, Order[]>();
  for (const o of db.orders) {
    if (o.deleted_at) continue;
    const list = ordersByUser.get(Number(o.user_id)) || [];
    list.push(o);
    ordersByUser.set(Number(o.user_id), list);
  }

  const subsByUser = new Map<number, Subscription[]>();
  for (const s of db.subscriptions) {
    if (s.deleted_at) continue;
    const list = subsByUser.get(Number(s.user_id)) || [];
    list.push(s);
    subsByUser.set(Number(s.user_id), list);
  }

  const salesOfAgent = (db.affiliateSales || [])
    .filter((s) => Number(s.agent_id) === Number(agentId))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  const packageNameById = new Map<number, string>(db.packages.map((p) => [p.id, p.name]));
  const moduleTitleById = new Map<string, string>(db.erpModules.map((m) => [String(m.id), m.title]));

  const orderTitle = (order: Order): string => {
    if (order.package_id && packageNameById.has(Number(order.package_id))) {
      return packageNameById.get(Number(order.package_id))!;
    }
    const moduleIds = Array.isArray(order.module_ids) ? order.module_ids : [];
    if (moduleIds.length) {
      const titles = moduleIds.map((id) => moduleTitleById.get(String(id))).filter(Boolean) as string[];
      if (titles.length) return `اشتراک سازمانی (${titles.slice(0, 2).join('، ')}${titles.length > 2 ? '…' : ''})`;
      return `اشتراک سازمانی (${moduleIds.length} ماژول)`;
    }
    return order.description || 'خرید اشتراک کارویتا';
  };

  const orderAmount = (order: Order): number => Math.max(0, Number(order.final_amount ?? order.amount ?? 0) || 0);

  /* ---------- مشتری‌ها: ثبت‌نام‌شده با کد نماینده + فروش‌های دستی ---------- */
  const customers = new Map<string, ManagerTeamAgentFullInfo['customers'][number]>();

  const ensureCustomer = (mobile: string, keyFallback: string) => {
    const normalized = normalizeIranMobile(mobile);
    const key = normalized || keyFallback;
    let entry = customers.get(key);
    if (!entry) {
      const platformUser = normalized ? usersByMobile.get(normalized) : undefined;
      entry = {
        key,
        user_id: platformUser?.id ?? null,
        name: platformUser ? fullNameOf(platformUser) : null,
        mobile: normalized || String(mobile || ''),
        is_platform_user: Boolean(platformUser),
        registered_at: platformUser?.created_at ?? null,
        purchases_count: 0,
        paid_purchases_count: 0,
        total_paid_amount: 0,
        subscriptions: [],
        purchases: [],
      };
      customers.set(key, entry);
    }
    return entry;
  };

  // ۱) کاربرانی که با کد معرف این نماینده ثبت‌نام کرده‌اند
  for (const u of db.users) {
    if (u.deleted_at || Number(u.agent_referred_by || 0) !== Number(agentId)) continue;
    const entry = ensureCustomer(u.mobile, `u${u.id}`);
    entry.user_id = u.id;
    entry.name = fullNameOf(u);
    entry.is_platform_user = true;
    entry.registered_at = u.created_at;
  }

  // ۲) فروش‌های دستی/CSV/Odoo این نماینده (مشتری ممکن است کاربر پلتفرم باشد یا نباشد)
  for (const sale of salesOfAgent) {
    const entry = ensureCustomer(sale.customer_mobile, `s${sale.id}`);
    if (!entry.name) entry.name = sale.customer_name || null;
    if (!entry.registered_at) entry.registered_at = sale.created_at;
    if (!sale.order_id) {
      entry.purchases.push({
        kind: 'sale',
        id: sale.id,
        date: sale.verified_at || sale.created_at,
        title: sale.product_name,
        amount: Number(sale.invoice_amount) || 0,
        status: sale.status === 'pending_verification' ? 'pending' : sale.status,
        source: sale.source || 'manual',
        invoice_ref: sale.invoice_number || null,
      });
    }
  }

  // ۳) اشتراک‌ها (شامل Trial رایگان) و سفارش‌های آنلاین هر مشتری
  for (const entry of customers.values()) {
    if (!entry.user_id) continue;
    const subs = (subsByUser.get(entry.user_id) || []).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    for (const s of subs) {
      const order = s.order_id ? (db.orders || []).find((o) => o.id === Number(s.order_id)) : undefined;
      const amount = order ? orderAmount(order) : 0;
      entry.subscriptions.push({
        id: s.id,
        title: s.title || (s.package_id ? packageNameById.get(Number(s.package_id)) : null) || 'اشتراک کارویتا',
        package_name: s.package_id ? packageNameById.get(Number(s.package_id)) || null : null,
        source: s.source || null,
        is_free: s.source === 'trial' || amount === 0,
        status: s.status || null,
        is_active: s.is_active ?? null,
        starts_at: s.starts_at || null,
        expires_at: s.expires_at || null,
        created_at: s.created_at || null,
        order_id: s.order_id ?? null,
        order_number: order?.order_number || null,
        order_status: order?.status || null,
        amount,
      });
    }
    const orders = (ordersByUser.get(entry.user_id) || []).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    for (const order of orders) {
      entry.purchases.push({
        kind: 'order',
        id: order.id,
        date: order.created_at,
        title: orderTitle(order),
        amount: orderAmount(order),
        status: order.status,
        source: 'online',
        invoice_ref: order.order_number || null,
      });
    }
  }

  // ۴) تجمیع نهایی هر مشتری
  for (const entry of customers.values()) {
    entry.purchases.sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());
    entry.purchases_count = entry.purchases.length;
    entry.paid_purchases_count = entry.purchases.filter(
      (p) => (p.kind === 'order' && p.status === 'paid') || (p.kind === 'sale' && p.status === 'verified')
    ).length;
    entry.total_paid_amount = entry.purchases
      .filter((p) => (p.kind === 'order' && p.status === 'paid') || (p.kind === 'sale' && p.status === 'verified'))
      .reduce((sum, p) => sum + p.amount, 0);
  }

  const customerList = [...customers.values()].sort((a, b) => {
    const ta = Math.max(
      new Date(a.registered_at || 0).getTime(),
      ...a.purchases.map((p) => new Date(p.date || 0).getTime())
    );
    const tb = Math.max(
      new Date(b.registered_at || 0).getTime(),
      ...b.purchases.map((p) => new Date(p.date || 0).getTime())
    );
    return tb - ta;
  });

  /* ---------- آمار خلاصه ---------- */
  const verifiedSales = salesOfAgent.filter((s) => s.status === 'verified');
  const managerCommissionEarned = (db.walletTransactions || [])
    .filter((t) => t.type === 'MANAGER_COMMISSION' && t.user_id === managerId && t.source_agent_id === agentId)
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

  const allSubscriptions = customerList.flatMap((c) => c.subscriptions);

  /* ---------- پروفایل کامل نماینده (بدون فیلدهای حساس) ---------- */
  const company = db.companies.find((c) => Number(c.user_id) === agent.id && !c.deleted_at) || null;

  return {
    ok: true,
    info: {
      agent: {
        ...sanitizeUserForAffiliate(agent),
        mobile: agent.mobile,
        job_title: agent.job_title || null,
        national_code: agent.national_code || null,
        has_national_id_card: Boolean(agent.national_id_card_path),
        status: agent.status || 'active',
        is_active: agent.is_active ?? true,
        affiliate_approved_at: agent.affiliate_approved_at || null,
        affiliate_city: agent.affiliate_city || null,
        affiliate_activity: agent.affiliate_activity || null,
        created_at: agent.created_at,
        updated_at: agent.updated_at || null,
        parent_manager: manager ? { id: manager.id, full_name: fullNameOf(manager), mobile: manager.mobile } : null,
      },
      company: company
        ? {
            name: company.name || null,
            industry: company.industry || null,
            employee_count: company.employee_count ?? null,
            national_id: company.national_id || null,
            registration_number: company.registration_number || null,
            economic_code: company.economic_code || null,
            province: company.province || null,
            city: company.city || null,
            address: company.address || null,
            phone: company.phone || null,
          }
        : null,
      stats: {
        customers_count: customerList.length,
        paying_customers_count: customerList.filter((c) => c.paid_purchases_count > 0).length,
        total_referrals: salesOfAgent.length,
        verified_sales_count: verifiedSales.length,
        verified_sales_amount: verifiedSales.reduce((sum, s) => sum + (Number(s.invoice_amount) || 0), 0),
        pending_sales_count: salesOfAgent.filter((s) => s.status === 'pending_verification').length,
        subscriptions_total: allSubscriptions.length,
        subscriptions_active: allSubscriptions.filter((s) => s.status === 'active' && s.is_active !== false).length,
        subscriptions_trial: allSubscriptions.filter((s) => s.source === 'trial').length,
        manager_commission_earned: managerCommissionEarned,
      },
      customers: customerList,
    },
  };
}
