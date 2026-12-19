import { db, User, Company, Order, Subscription, AffiliateSaleRecord } from '../db';
import { getEffectiveAffiliateRole, normalizeIranMobile } from './authService';
import {
  CustomerEntry,
  CommissionStatus,
  computeCommissionForViewer,
  getReferralOverviewForUser,
} from './referralOverview';

export interface CustomerProfileDetails {
  user_id: number | null;
  is_platform_user: boolean;
  full_name: string;
  first_name: string | null;
  last_name: string | null;
  mobile: string;
  email: string | null;
  national_code: string | null;
  national_code_masked: string | null;
  job_title: string | null;
  role: string | null;
  affiliate_role: string | null;
  status: string | null;
  is_active: boolean | null;
  mobile_verified_at: string | null;
  registered_at: string | null;
  has_national_id_card: boolean;
  has_used_trial: boolean;
}

export interface CompanyDetails {
  id: number;
  name: string;
  industry: string | null;
  employee_count: number | null;
  economic_code: string | null;
  registration_number: string | null;
  national_id: string | null;
  postal_code: string | null;
  province: string | null;
  city: string | null;
  address: string | null;
  phone: string | null;
  subdomain: string | null;
  erp_status: string | null;
  status: string | null;
  is_active: boolean | null;
  created_at: string | null;
}

export interface CustomerOrderDetails {
  id: number;
  order_number: string | null;
  title: string;
  package_name: string | null;
  order_type: string | null;
  status: string;
  amount: number;
  subtotal: number;
  final_amount: number;
  created_at: string | null;
  modules: string[];
  is_free_trial: boolean;
  invoice_ref: string | null;
  subscription: {
    id: number;
    title: string | null;
    source: string;
    status: string;
    is_free_trial: boolean;
    starts_at: string | null;
    expires_at: string | null;
  } | null;
  commission_amount: number;
  commission_status: CommissionStatus;
  commission_available_at: string | null;
}

export interface CustomerSubscriptionDetails {
  id: number;
  title: string;
  package_name: string | null;
  source: string;
  status: string;
  is_free_trial: boolean;
  is_estimated_history: boolean;
  archived_after_purchase: boolean;
  amount: number;
  starts_at: string | null;
  expires_at: string | null;
  created_at: string | null;
  billing_period: string | null;
  user_count: number | null;
  modules: string[];
  order_id: number | null;
  order_number: string | null;
  commission_amount: number;
  commission_status: CommissionStatus;
  commission_available_at: string | null;
}

export interface CustomerManualSaleDetails {
  id: number;
  product_name: string;
  amount: number;
  status: string;
  source: string;
  invoice_number: string | null;
  notes: string | null;
  rejection_reason: string | null;
  created_at: string | null;
  verified_at: string | null;
  commission_amount: number;
  commission_status: CommissionStatus;
  commission_available_at: string | null;
}

export interface ReferredCustomerDetails {
  customer_key: string;
  group_agent_id: number;
  group_role: string;
  generated_at: string;
  profile: CustomerProfileDetails;
  company: CompanyDetails | null;
  orders: CustomerOrderDetails[];
  subscriptions: CustomerSubscriptionDetails[];
  manual_sales: CustomerManualSaleDetails[];
  summary: {
    orders_count: number;
    paid_orders_count: number;
    paid_orders_total: number;
    subscriptions_count: number;
    trial_subscriptions_count: number;
    manual_sales_count: number;
    commission_total: number;
    commission_pending: number;
  };
}

export type CustomerDetailsResult =
  | { ok: true; details: ReferredCustomerDetails }
  | { ok: false; status: number; code: string; error: string };

const EMPTY_COMMISSION = { amount: 0, status: null as CommissionStatus, available_at: null as string | null };

function maskNationalCode(code?: string | null): string | null {
  const c = String(code || '').replace(/\D/g, '');
  if (!c) return null;
  if (c.length < 7) return `${c.slice(0, 2)}****`;
  return `${c.slice(0, 3)}${'*'.repeat(c.length - 6)}${c.slice(-3)}`;
}

function isTrialSubscription(sub: Subscription): boolean {
  if (sub.source === 'trial') return true;
  const title = String(sub.title || '');
  const packageName = String((sub as any).package_name || '');
  return (
    title.includes('دوره آزمایشی') ||
    title.includes('دوره ۵ روزه') ||
    title.includes('دوره 5 روزه') ||
    title.includes('۵ روز رایگان') ||
    title.includes('5 روز رایگان') ||
    packageName.includes('آزمایشی ۵ روزه') ||
    packageName.includes('آزمایشی 5 روزه')
  );
}

function userFullName(user: User): string {
  return [user.first_name, user.last_name].filter(Boolean).join(' ').trim() || user.name || user.mobile || '';
}

function mapCompany(company: Company | undefined): CompanyDetails | null {
  if (!company) return null;
  return {
    id: company.id,
    name: company.name,
    industry: company.industry || null,
    employee_count: company.employee_count ?? null,
    economic_code: company.economic_code || null,
    registration_number: company.registration_number || null,
    national_id: company.national_id || null,
    postal_code: company.postal_code || null,
    province: company.province || null,
    city: company.city || null,
    address: company.address || null,
    phone: company.phone || null,
    subdomain: company.subdomain || null,
    erp_status: company.erp_status || null,
    status: company.status || null,
    is_active: typeof company.is_active === 'boolean' ? company.is_active : null,
    created_at: company.created_at || null,
  };
}

export function getReferredCustomerDetailsForViewer(
  viewerId: number,
  groupAgentIdInput: number | string,
  customerKeyInput: string
): CustomerDetailsResult {
  const viewer = db.getUserById(Number(viewerId));
  if (!viewer || viewer.deleted_at) {
    return { ok: false, status: 401, code: 'UNAUTHORIZED', error: 'نیاز به ورود مجدد دارید.' };
  }
  const viewerRole = getEffectiveAffiliateRole(viewer);
  if (!['agent', 'manager', 'admin'].includes(viewerRole)) {
    return { ok: false, status: 403, code: 'FORBIDDEN', error: 'دسترسی به پنل نمایندگی ندارید.' };
  }

  const groupAgentId = Number(groupAgentIdInput);
  const customerKey = String(customerKeyInput || '').trim();
  if (!Number.isFinite(groupAgentId) || groupAgentId <= 0 || !customerKey) {
    return { ok: false, status: 400, code: 'INVALID_REQUEST', error: 'شناسه نماینده یا مشتری نامعتبر است.' };
  }

  // کنترل دسترسی با همان محدوده دید «تاریخچه معرفی‌ها»:
  // نماینده فقط گروه خودش و مدیر فروش فقط خودش + نمایندگان تیمش.
  const overview = getReferralOverviewForUser(viewer.id);
  const group = overview.groups.find((g) => Number(g.agent_id) === groupAgentId);
  if (!group) {
    return { ok: false, status: 403, code: 'FORBIDDEN', error: 'شما به اطلاعات این مشتری دسترسی ندارید.' };
  }

  const normalizedKeyPhone = normalizeIranMobile(customerKey);
  const entry: CustomerEntry | undefined = group.customers.find(
    (c) =>
      c.key === customerKey ||
      c.mobile === customerKey ||
      Boolean(normalizedKeyPhone && normalizeIranMobile(c.mobile) && normalizeIranMobile(c.mobile) === normalizedKeyPhone)
  );
  if (!entry) {
    return { ok: false, status: 404, code: 'NOT_FOUND', error: 'مشتری مورد نظر در فهرست معرفی‌های شما یافت نشد.' };
  }

  let legacySale: AffiliateSaleRecord | undefined;
  if (entry.key.startsWith('s')) {
    legacySale = db.affiliateSales.find((s) => `s${s.id}` === entry.key);
  }
  const normalizedMobile =
    normalizeIranMobile(entry.mobile) ||
    (entry.key.startsWith('s') ? normalizeIranMobile(legacySale?.customer_mobile) : '');

  let user: User | undefined;
  if (entry.key.startsWith('u')) {
    const byKeyId = Number(entry.key.slice(1));
    if (Number.isFinite(byKeyId) && byKeyId > 0) {
      const candidate = db.getUserById(byKeyId);
      // فقط کاربری که واقعاً به همین نماینده/گروه منتسب است (جلوگیری از افشای اطلاعات کاربران دیگر)
      if (
        candidate &&
        !candidate.deleted_at &&
        Number(candidate.agent_referred_by) === groupAgentId
      ) {
        user = candidate;
      }
    }
  }
  if (!user && normalizedMobile) {
    user = db.users.find(
      (u) =>
        !u.deleted_at &&
        Number(u.agent_referred_by) === groupAgentId &&
        normalizeIranMobile(u.mobile) === normalizedMobile
    );
  }

  const moduleTitleById = new Map<string, string>(db.erpModules.map((m) => [String(m.id), m.title]));
  const packageById = new Map<number, { name: string; price: number }>(
    db.packages.map((p) => [Number(p.id), { name: p.name, price: Number(p.price) || 0 }])
  );
  const moduleNames = (ids?: Array<string | number> | null): string[] => {
    const list = Array.isArray(ids) ? ids.map(String) : [];
    const names = list.map((id) => moduleTitleById.get(id)).filter(Boolean) as string[];
    return names.length > 0 ? names : list;
  };

  const orderById = new Map<number, Order>();
  for (const o of db.orders) {
    if (!o.deleted_at) orderById.set(Number(o.id), o);
  }
  const subByOrderId = new Map<number, Subscription>();
  for (const s of db.subscriptions) {
    if (!s.deleted_at && s.order_id) subByOrderId.set(Number(s.order_id), s);
  }
  const saleByOrderId = new Map<number, AffiliateSaleRecord>();
  for (const s of db.affiliateSales) {
    if (s.order_id && Number(s.agent_id) === groupAgentId) {
      saleByOrderId.set(Number(s.order_id), s);
    }
  }
  const txsBySaleId = new Map<number, typeof db.walletTransactions>();
  for (const t of db.walletTransactions) {
    if (!t.sale_id) continue;
    const list = txsBySaleId.get(Number(t.sale_id)) || [];
    list.push(t);
    txsBySaleId.set(Number(t.sale_id), list);
  }
  const commissionForSale = (sale: AffiliateSaleRecord | undefined) => {
    if (!sale) return { ...EMPTY_COMMISSION };
    return computeCommissionForViewer(txsBySaleId.get(Number(sale.id)) || [], viewer.id, groupAgentId);
  };

  const fullName = user ? userFullName(user) : entry.name || legacySale?.customer_name || 'مشتری';
  const profile: CustomerProfileDetails = {
    user_id: user?.id ?? null,
    is_platform_user: Boolean(user) || entry.is_platform_user,
    full_name: fullName,
    first_name: user?.first_name || null,
    last_name: user?.last_name || null,
    mobile: user?.mobile || entry.mobile || '',
    email: user?.email || null,
    national_code: user?.national_code || null,
    national_code_masked: maskNationalCode(user?.national_code) || entry.national_code_masked || null,
    job_title: user?.job_title || null,
    role: user?.role || null,
    affiliate_role: user?.affiliate_role || null,
    status: user?.status || null,
    is_active: user ? user.is_active !== false : null,
    mobile_verified_at: user?.mobile_verified_at || null,
    registered_at: user?.created_at || entry.registered_at || legacySale?.created_at || null,
    has_national_id_card: Boolean(user?.national_id_card_path),
    has_used_trial:
      Boolean(user?.has_used_trial) ||
      Boolean(user?.trial_history?.length) ||
      db.subscriptions.some(
        (s) => Number(s.user_id) === Number(user?.id) && !s.deleted_at && isTrialSubscription(s)
      ),
  };

  const company = user
    ? db.companies.find((c) => Number(c.user_id) === Number(user.id) && !c.deleted_at)
    : undefined;

  // ---------------------------------------------------------------------------
  // سفارش‌ها: همه سفارش‌های ثبت‌شده (بدون فیلتر پرداخت‌شده یا مبلغ > 0)
  // ---------------------------------------------------------------------------
  const userOrders = user
    ? db.orders
        .filter((o) => Number(o.user_id) === Number(user.id) && !o.deleted_at)
        .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
    : [];

  const orders: CustomerOrderDetails[] = userOrders.map((order) => {
    const sub = subByOrderId.get(Number(order.id));
    const pkg = order.package_id ? packageById.get(Number(order.package_id)) : undefined;
    const modules = moduleNames(sub?.module_ids?.length ? sub.module_ids : order.module_ids);
    const isTrial = Boolean(sub && isTrialSubscription(sub));
    const sale = saleByOrderId.get(Number(order.id));
    const commission = commissionForSale(sale);
    const title =
      sub?.title ||
      pkg?.name ||
      (modules.length > 0 ? `اشتراک سازمانی (${modules.slice(0, 2).join('، ')}${modules.length > 2 ? '…' : ''})` : '') ||
      order.description ||
      'سفارش کارویتا';
    return {
      id: order.id,
      order_number: order.order_number || null,
      title,
      package_name: pkg?.name || null,
      order_type: order.order_type || null,
      status: order.status,
      amount: Number(order.amount) || 0,
      subtotal: Number(order.subtotal ?? order.amount ?? 0) || 0,
      final_amount: Number(order.final_amount ?? order.amount ?? 0) || 0,
      created_at: order.created_at || null,
      modules,
      is_free_trial: isTrial || (Number(order.final_amount ?? order.amount ?? 0) === 0 && Boolean(sub?.source === 'trial')),
      invoice_ref: sale?.invoice_number || order.order_number || null,
      subscription: sub
        ? {
            id: sub.id,
            title: sub.title || pkg?.name || null,
            source: sub.source,
            status: sub.status,
            is_free_trial: isTrialSubscription(sub),
            starts_at: sub.starts_at || null,
            expires_at: sub.expires_at || null,
          }
        : null,
      commission_amount: commission.amount,
      commission_status: commission.status,
      commission_available_at: commission.available_at,
    };
  });

  // ---------------------------------------------------------------------------
  // اشتراک‌ها: همه وضعیت‌ها (فعال/منقضی/لغوشده) شامل دوره آزمایشی ۵ روزه رایگان
  // ---------------------------------------------------------------------------
  const subscriptions: CustomerSubscriptionDetails[] = [];
  const seenTrialIds = new Set<number>();
  const currentSubscriptions = user
    ? db.subscriptions
        .filter((s) => Number(s.user_id) === Number(user.id) && !s.deleted_at)
        .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
    : [];

  for (const sub of currentSubscriptions) {
    const isTrial = isTrialSubscription(sub);
    if (isTrial) seenTrialIds.add(Number(sub.id));
    const pkg = sub.package_id ? packageById.get(Number(sub.package_id)) : undefined;
    let linkedOrder = sub.order_id ? orderById.get(Number(sub.order_id)) : undefined;
    if (!linkedOrder) {
      linkedOrder = userOrders.find((o) => Number(o.subscription_id) === Number(sub.id));
    }
    const modules = moduleNames(sub.module_ids);
    const sale = linkedOrder ? saleByOrderId.get(Number(linkedOrder.id)) : undefined;
    const commission = commissionForSale(sale);
    const amount = isTrial
      ? 0
      : Number(
          linkedOrder
            ? linkedOrder.final_amount ?? linkedOrder.amount ?? 0
            : pkg?.price ?? 0
        ) || 0;
    const title = isTrial
      ? sub.title || 'دوره آزمایشی ۵ روزه رایگان'
      : sub.title || pkg?.name || 'اشتراک کارویتا';
    subscriptions.push({
      id: sub.id,
      title,
      package_name: pkg?.name || (isTrial ? 'آزمایشی ۵ روزه کارویتا' : null),
      source: isTrial ? 'trial' : sub.source,
      status: sub.status,
      is_free_trial: isTrial,
      is_estimated_history: false,
      archived_after_purchase: false,
      amount: isTrial ? 0 : amount,
      starts_at: sub.starts_at || null,
      expires_at: sub.expires_at || null,
      created_at: sub.created_at || null,
      billing_period: sub.billing_period || null,
      user_count: sub.user_count ?? null,
      modules,
      order_id: linkedOrder?.id ?? (sub.order_id ?? null),
      order_number: linkedOrder?.order_number || null,
      commission_amount: commission.amount,
      commission_status: commission.status,
      commission_available_at: commission.available_at,
    });
  }

  // دوره‌های آزمایشی حذف‌شده هنگام خرید (آرشیو جدید در trial_history)
  const trialHistory = user && Array.isArray(user.trial_history) ? user.trial_history : [];
  for (const h of trialHistory) {
    if (seenTrialIds.has(Number(h.subscription_id))) continue;
    seenTrialIds.add(Number(h.subscription_id));
    const pkg = h.package_id ? packageById.get(Number(h.package_id)) : undefined;
    subscriptions.push({
      id: Number(h.subscription_id),
      title: h.title || 'دوره آزمایشی ۵ روزه رایگان',
      package_name: pkg?.name || 'آزمایشی ۵ روزه کارویتا',
      source: 'trial',
      status: 'expired',
      is_free_trial: true,
      is_estimated_history: false,
      archived_after_purchase: true,
      amount: 0,
      starts_at: h.starts_at || null,
      expires_at: h.expires_at || null,
      created_at: h.created_at || h.removed_at || null,
      billing_period: h.billing_period || null,
      user_count: h.user_count ?? null,
      modules: moduleNames(h.module_ids),
      order_id: null,
      order_number: null,
      commission_amount: 0,
      commission_status: null,
      commission_available_at: null,
    });
  }

  // سازگاری با کاربران قدیمی‌تر که دوره آزمایشی‌شان پیش از افزوده‌شدن آرشیو حذف شده است.
  if (
    user?.has_used_trial &&
    !user.trial_history?.length &&
    !currentSubscriptions.some((s) => isTrialSubscription(s))
  ) {
    subscriptions.push({
      id: -Number(user.id),
      title: 'دوره آزمایشی ۵ روزه رایگان',
      package_name: 'آزمایشی ۵ روزه کارویتا',
      source: 'trial',
      status: 'expired',
      is_free_trial: true,
      is_estimated_history: true,
      archived_after_purchase: true,
      amount: 0,
      starts_at: null,
      expires_at: null,
      created_at: null,
      billing_period: null,
      user_count: null,
      modules: [],
      order_id: null,
      order_number: null,
      commission_amount: 0,
      commission_status: null,
      commission_available_at: null,
    });
  }
  subscriptions.sort(
    (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
  );

  // ---------------------------------------------------------------------------
  // فروش‌های دستی ثبت‌شده برای این مشتری (بدون فروش متصل به سفارش آنلاین)
  // ---------------------------------------------------------------------------
  const manualSales = db.affiliateSales
    .filter((s) => {
      if (Number(s.agent_id) !== groupAgentId || s.order_id) return false;
      if (normalizedMobile) {
        return normalizeIranMobile(s.customer_mobile) === normalizedMobile;
      }
      return entry.key.startsWith('s') && `s${s.id}` === entry.key;
    })
    .sort(
      (a, b) =>
        new Date(b.verified_at || b.created_at || 0).getTime() -
        new Date(a.verified_at || a.created_at || 0).getTime()
    );

  const manual_sales: CustomerManualSaleDetails[] = manualSales.map((sale) => {
    const commission = commissionForSale(sale);
    return {
      id: sale.id,
      product_name: sale.product_name || 'فروش دستی',
      amount: Number(sale.invoice_amount) || 0,
      status: sale.status,
      source: sale.source || 'manual',
      invoice_number: sale.invoice_number || null,
      notes: sale.notes || null,
      rejection_reason: sale.rejection_reason || null,
      created_at: sale.created_at || null,
      verified_at: sale.verified_at || null,
      commission_amount: commission.amount,
      commission_status: commission.status,
      commission_available_at: commission.available_at,
    };
  });

  const commissionTotal =
    orders.reduce((sum, o) => sum + o.commission_amount, 0) +
    manual_sales.reduce((sum, s) => sum + s.commission_amount, 0);
  const commissionPending =
    orders.reduce((sum, o) => sum + (o.commission_status === 'pending' ? o.commission_amount : 0), 0) +
    manual_sales.reduce((sum, s) => sum + (s.commission_status === 'pending' ? s.commission_amount : 0), 0);

  const details: ReferredCustomerDetails = {
    customer_key: entry.key,
    group_agent_id: groupAgentId,
    group_role: group.role,
    generated_at: new Date().toISOString(),
    profile,
    company: mapCompany(company),
    orders,
    subscriptions,
    manual_sales,
    summary: {
      orders_count: orders.length,
      paid_orders_count: orders.filter((o) => o.status === 'paid').length,
      paid_orders_total: orders
        .filter((o) => o.status === 'paid')
        .reduce((sum, o) => sum + o.final_amount, 0),
      subscriptions_count: subscriptions.length,
      trial_subscriptions_count: subscriptions.filter((s) => s.is_free_trial).length,
      manual_sales_count: manual_sales.length,
      commission_total: commissionTotal,
      commission_pending: commissionPending,
    },
  };

  return { ok: true, details };
}
