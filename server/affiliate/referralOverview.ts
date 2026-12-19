import { db, AffiliateSaleRecord, Order, Subscription, User, WalletTransaction } from '../db';
import { getEffectiveAffiliateRole, normalizeIranMobile } from './authService';

/* ============================================================================
   نمای کلی «تاریخچه معرفی‌ها» (Agent / Sales Manager)
   - یک بار پیمایش آرایه‌ها و ساخت Map برای جلوگیری از N+1
   - دسترسی فقط بر اساس نقش کاربرِ توکن (بدون پارامتر شناسه از کلاینت)
   - برای نماینده: فقط مشتریان خودش
   - برای مدیر فروش: خودش + نمایندگان زیرمجموعه (parent_manager_id)
   ========================================================================== */

export type CommissionStatus = 'pending' | 'settled' | 'reversed' | null;

export interface PurchaseRow {
  kind: 'order' | 'sale';
  id: number;
  date: string;
  title: string;
  amount: number;
  /** وضعیت پرداخت سفارش یا وضعیت تایید فروش دستی */
  status: string;
  source: string | null;
  invoice_ref: string | null;
  commission_amount: number;
  commission_status: CommissionStatus;
  commission_available_at: string | null;
}

export interface CustomerEntry {
  key: string;
  name: string | null;
  mobile: string;
  is_platform_user: boolean;
  registered_at: string | null;
  national_code_masked: string | null;
  purchases_count: number;
  paid_purchases_count: number;
  total_paid_amount: number;
  commission_total: number;
  commission_pending: number;
  purchases: PurchaseRow[];
}

export interface AgentGroup {
  agent_id: number;
  is_self: boolean;
  name: string;
  mobile: string;
  agent_referral_code: string | null;
  role: string;
  customers_count: number;
  paying_customers_count: number;
  total_paid_amount: number;
  commission_total: number;
  commission_pending: number;
  customers: CustomerEntry[];
}

export interface ReferralOverview {
  role: string;
  generated_at: string;
  groups: AgentGroup[];
}

function userDisplayName(user: User): string {
  return [user.first_name, user.last_name].filter(Boolean).join(' ').trim() || user.name || user.mobile;
}

function maskNationalCode(code?: string | null): string | null {
  const c = String(code || '').replace(/\D/g, '');
  if (c.length < 7) return c ? `${c.slice(0, 2)}****` : null;
  return `${c.slice(0, 3)}${'*'.repeat(c.length - 6)}${c.slice(-3)}`;
}

function orderAmount(order: Order): number {
  return Math.max(0, Number(order.final_amount ?? order.amount ?? 0) || 0);
}

/** محاسبه پورسانت قابل مشاهده بیننده برای یک فروش مشخص */
export function computeCommissionForViewer(
  txs: WalletTransaction[],
  viewerId: number,
  groupAgentId: number
): { amount: number; status: CommissionStatus; available_at: string | null } {
  const isSelf = groupAgentId === viewerId;
  const relevant = txs.filter((t) => {
    if (t.user_id !== viewerId) return false;
    if (t.type === 'DIRECT_COMMISSION') return isSelf && !t.source_agent_id;
    if (t.type === 'MANAGER_COMMISSION') return !isSelf && t.source_agent_id === groupAgentId;
    if (t.type === 'COMMISSION_REVERSAL') {
      return isSelf ? !t.source_agent_id : t.source_agent_id === groupAgentId;
    }
    return false;
  });
  if (relevant.length === 0) return { amount: 0, status: null, available_at: null };

  const net = relevant.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
  const positive = relevant.find((t) => t.type === 'DIRECT_COMMISSION' || t.type === 'MANAGER_COMMISSION');
  if (!positive) return { amount: 0, status: net === 0 ? 'reversed' : null, available_at: null };

  if (net <= 0) return { amount: 0, status: 'reversed', available_at: null };
  const pending = Boolean(positive.available_at && new Date(positive.available_at).getTime() > Date.now());
  return {
    amount: Math.max(0, net),
    status: pending ? 'pending' : 'settled',
    available_at: positive.available_at || null,
  };
}

export interface ReferralOverviewOptions {
  /** personal: فقط فعالیت شخصی نماینده (بدون نمایندگان زیرمجموعه) */
  scope?: 'personal' | 'team';
}

export function getReferralOverviewForUser(viewerId: number, options: ReferralOverviewOptions = {}): ReferralOverview {
  const viewer = db.getUserById(viewerId);
  const role = getEffectiveAffiliateRole(viewer);
  const generated_at = new Date().toISOString();
  if (!viewer || viewer.deleted_at || !['agent', 'manager', 'admin'].includes(role)) {
    return { role, generated_at, groups: [] };
  }

  /* ---------- ایندکس‌های یک‌باره (O(N)) ---------- */
  const users = db.users.filter((u) => !u.deleted_at);


  const referredUsersByAgent = new Map<number, User[]>();
  for (const u of users) {
    const agentId = Number(u.agent_referred_by || 0);
    if (!agentId) continue;
    const list = referredUsersByAgent.get(agentId) || [];
    list.push(u);
    referredUsersByAgent.set(agentId, list);
  }

  const ordersByUser = new Map<number, Order[]>();
  for (const o of db.orders) {
    if (o.deleted_at) continue;
    const list = ordersByUser.get(Number(o.user_id)) || [];
    list.push(o);
    ordersByUser.set(Number(o.user_id), list);
  }

  const salesByAgent = new Map<number, AffiliateSaleRecord[]>();
  const saleByOrderId = new Map<number, AffiliateSaleRecord>();
  for (const s of db.affiliateSales) {
    const list = salesByAgent.get(Number(s.agent_id)) || [];
    list.push(s);
    salesByAgent.set(Number(s.agent_id), list);
    if (s.order_id) saleByOrderId.set(Number(s.order_id), s);
  }

  const txsBySaleId = new Map<number, WalletTransaction[]>();
  for (const t of db.walletTransactions) {
    if (!t.sale_id) continue;
    const list = txsBySaleId.get(Number(t.sale_id)) || [];
    list.push(t);
    txsBySaleId.set(Number(t.sale_id), list);
  }

  const packageNameById = new Map<number, string>(db.packages.map((p) => [p.id, p.name]));
  const moduleTitleById = new Map<string, string>(db.erpModules.map((m) => [String(m.id), m.title]));
  const subscriptionByOrderId = new Map<number, Subscription>();
  for (const s of db.subscriptions) {
    if (s.order_id) subscriptionByOrderId.set(Number(s.order_id), s);
  }

  /* ---------- پورسانت قابل مشاهده برای این بیننده ---------- */
  const commissionForSale = (
    saleId: number,
    groupAgentId: number
  ): { amount: number; status: CommissionStatus; available_at: string | null } => {
    return computeCommissionForViewer(txsBySaleId.get(saleId) || [], viewer.id, groupAgentId);
  };

  const orderTitle = (order: Order): string => {
    const sub = subscriptionByOrderId.get(order.id);
    if (sub?.title) return sub.title;
    if (order.package_id && packageNameById.has(Number(order.package_id))) {
      return packageNameById.get(Number(order.package_id))!;
    }
    const moduleIds = Array.isArray(order.module_ids) ? order.module_ids : [];
    if (moduleIds.length) {
      const titles = moduleIds.map((id) => moduleTitleById.get(String(id))).filter(Boolean) as string[];
      return titles.length ? `اشتراک سازمانی (${titles.slice(0, 2).join('، ')}${titles.length > 2 ? '…' : ''})` : `اشتراک سازمانی (${moduleIds.length} ماژول)`;
    }
    return order.description || 'خرید اشتراک کارویتا';
  };

  /* ---------- ساخت گروه‌ها ---------- */
  const buildGroup = (agent: User, isSelf: boolean): AgentGroup => {
    const customers = new Map<string, CustomerEntry>();
    const customerByPhone = new Map<string, CustomerEntry>();

    const ensureCustomer = (mobile: string, keyFallback: string): CustomerEntry => {
      const normalizedMobile = normalizeIranMobile(mobile);
      const key = normalizedMobile || keyFallback;
      let entry = customers.get(key);
      if (!entry) {
        entry = {
          key,
          name: null,
          mobile: normalizedMobile || mobile || '',
          is_platform_user: false,
          registered_at: null,
          national_code_masked: null,
          purchases_count: 0,
          paid_purchases_count: 0,
          total_paid_amount: 0,
          commission_total: 0,
          commission_pending: 0,
          purchases: [],
        };
        customers.set(key, entry);
        if (normalizedMobile) customerByPhone.set(normalizedMobile, entry);
      }
      return entry;
    };

    // ۱) مشتریان ثبت‌نام‌شده با کد معرف نمایندگی
    const referredUsers = referredUsersByAgent.get(agent.id) || [];
    for (const u of referredUsers) {
      const entry = ensureCustomer(u.mobile, `u${u.id}`);
      entry.name = userDisplayName(u);
      entry.is_platform_user = true;
      entry.registered_at = u.created_at;
      entry.national_code_masked = maskNationalCode(u.national_code);
    }

    // ۲) سفارش‌های آن کاربران (شامل آنلاین و هر وضعیتی)
    for (const u of referredUsers) {
      const entry = customerByPhone.get(normalizeIranMobile(u.mobile)) || ensureCustomer(u.mobile, `u${u.id}`);
      for (const order of ordersByUser.get(u.id) || []) {
        const sale = saleByOrderId.get(order.id);
        const commission = sale?.agent_id === agent.id ? commissionForSale(sale.id, agent.id) : { amount: 0, status: null as CommissionStatus, available_at: null };
        const row: PurchaseRow = {
          kind: 'order',
          id: order.id,
          date: order.created_at,
          title: orderTitle(order),
          amount: orderAmount(order),
          status: order.status,
          source: 'online',
          invoice_ref: order.order_number || null,
          commission_amount: commission.amount,
          commission_status: commission.status,
          commission_available_at: commission.available_at,
        };
        entry.purchases.push(row);
        if (order.status === 'paid') {
          entry.paid_purchases_count++;
          entry.total_paid_amount += row.amount;
        }
      }
    }

    // ۳) فروش‌های دستی/CSV/Odoo ثبت‌شده توسط این نماینده
    for (const sale of salesByAgent.get(agent.id) || []) {
      if (sale.status === 'rejected' || sale.order_id) continue;
      const entry = ensureCustomer(sale.customer_mobile, `s${sale.id}`);
      if (!entry.name) entry.name = sale.customer_name || null;
      if (!entry.registered_at) entry.registered_at = sale.created_at;
      const commission = commissionForSale(sale.id, agent.id);
      entry.purchases.push({
        kind: 'sale',
        id: sale.id,
        date: sale.verified_at || sale.created_at,
        title: sale.product_name,
        amount: Number(sale.invoice_amount) || 0,
        status: sale.status === 'pending_verification' ? 'pending' : sale.status,
        source: sale.source || 'manual',
        invoice_ref: sale.invoice_number || null,
        commission_amount: commission.amount,
        commission_status: commission.status,
        commission_available_at: commission.available_at,
      });
      if (sale.status === 'verified') {
        entry.paid_purchases_count++;
        entry.total_paid_amount += Number(sale.invoice_amount) || 0;
      }
    }

    // ۴) تجمیع و مرتب‌سازی
    const list = [...customers.values()].map((entry) => {
      entry.purchases.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      entry.purchases_count = entry.purchases.length;
      entry.commission_total = entry.purchases.reduce((s, p) => s + p.commission_amount, 0);
      entry.commission_pending = entry.purchases.reduce(
        (s, p) => s + (p.commission_status === 'pending' ? p.commission_amount : 0),
        0
      );
      return entry;
    });
    list.sort((a, b) => {
      const ta = Math.max(new Date(a.registered_at || 0).getTime(), ...a.purchases.map((p) => new Date(p.date).getTime()));
      const tb = Math.max(new Date(b.registered_at || 0).getTime(), ...b.purchases.map((p) => new Date(p.date).getTime()));
      return tb - ta;
    });

    return {
      agent_id: agent.id,
      is_self: isSelf,
      name: userDisplayName(agent),
      mobile: agent.mobile,
      agent_referral_code: agent.agent_referral_code || null,
      role: getEffectiveAffiliateRole(agent),
      customers_count: list.length,
      paying_customers_count: list.filter((c) => c.paid_purchases_count > 0).length,
      total_paid_amount: list.reduce((s, c) => s + c.total_paid_amount, 0),
      commission_total: list.reduce((s, c) => s + c.commission_total, 0),
      commission_pending: list.reduce((s, c) => s + c.commission_pending, 0),
      customers: list,
    };
  };

  let agents: User[] = [viewer];
  if (role === 'manager' && options.scope !== 'personal') {
    const team = users
      .filter(
        (u) =>
          u.id !== viewer.id &&
          Number(u.parent_manager_id) === viewer.id &&
          (u.affiliate_role === 'agent' || u.affiliate_role === 'manager')
      )
      .sort((a, b) => userDisplayName(a).localeCompare(userDisplayName(b), 'fa'));
    agents = [viewer, ...team];
  }

  return {
    role,
    generated_at,
    groups: agents.map((agent, idx) => buildGroup(agent, idx === 0)),
  };
}
