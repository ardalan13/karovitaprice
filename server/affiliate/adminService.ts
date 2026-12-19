import { db, AffiliateApplication, AffiliateApplicationType, AffiliateApplicationStatus, AffiliateSaleStatus, User } from '../db';
import { getEffectiveAffiliateRole, isCollaborationReferralCodeDisabled, normalizeIranMobile, sanitizeUserForAffiliate } from './authService';
import { ensureAgentReferralCode } from './hierarchyService';
import { ensureSalesManagerCode, findActiveSalesManagerByCode, isActiveSalesManager, salesManagerCanonicalCode } from './managerCodeService';
import { matchesManagerCode } from './managerCodeLib';
import { createReferralSale, countDistinctVerifiedCustomers, parseCsvSalesText } from './salesService';
import { settleCommissionsForSale, reverseCommissionsForSale } from './walletService';
import { mapTypeToApi } from './applicationService';
import { pushAgentToOdoo, getOdooAdapterStatus } from './odooAdapter';
import { notifyPartnerRequestApproved, notifyPartnerRequestRejected } from '../notificationService';
import { STANDARD_REJECTION_REASONS, getRejectionLabel } from './rejectionReasons';

export function getAffiliateAdminStats() {
  const activeUsers = db.users.filter(u => !u.deleted_at);
  const regularUsers = activeUsers.filter(u => getEffectiveAffiliateRole(u) === 'user').length;
  const pendingAgents = activeUsers.filter(u => getEffectiveAffiliateRole(u) === 'pending_agent').length;
  const agents = activeUsers.filter(u => getEffectiveAffiliateRole(u) === 'agent').length;
  const managers = activeUsers.filter(u => getEffectiveAffiliateRole(u) === 'manager').length;

  const pendingAgentRequests = db.affiliateApplications.filter(
    a => a.type === 'agent_request' && a.status === 'pending'
  ).length;
  const pendingManagerRequests = db.affiliateApplications.filter(
    a => a.type === 'manager_upgrade' && a.status === 'pending'
  ).length;
  const pendingSales = db.affiliateSales.filter(s => s.status === 'pending_verification').length;
  const verifiedSales = db.affiliateSales.filter(s => s.status === 'verified');
  const totalVerifiedAmount = verifiedSales.reduce((sum, s) => sum + (Number(s.invoice_amount) || 0), 0);

  return {
    users_count: regularUsers,
    pending_agents_count: pendingAgents,
    agents_count: agents,
    managers_count: managers,
    pending_agent_requests: pendingAgentRequests,
    pending_manager_requests: pendingManagerRequests,
    total_pending_requests: pendingAgentRequests + pendingManagerRequests,
    pending_sales_verification: pendingSales,
    verified_sales_count: verifiedSales.length,
    total_verified_amount: totalVerifiedAmount,
    pending_payouts_count: db.payoutRequests.filter(p => p.status === 'pending').length,
    odoo_status: getOdooAdapterStatus(),
  };
}

export function listAdminRequests(filter?: { type?: string; status?: string }) {
  const rawType = String(filter?.type || '').trim().toUpperCase();
  const rawStatus = String(filter?.status || '').trim().toLowerCase();

  let typeFilter: AffiliateApplicationType | null = null;
  if (rawType === 'BECOME_AGENT' || rawType === 'AGENT_REQUEST') typeFilter = 'agent_request';
  if (rawType === 'UPGRADE_TO_MANAGER' || rawType === 'MANAGER_UPGRADE') typeFilter = 'manager_upgrade';

  const statusFilter: AffiliateApplicationStatus | null =
    rawStatus === 'pending' || rawStatus === 'approved' || rawStatus === 'rejected'
      ? (rawStatus as AffiliateApplicationStatus)
      : null;

  return db.affiliateApplications
    .filter(a => (!typeFilter || a.type === typeFilter) && (!statusFilter || a.status === statusFilter))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map(a => {
      const user = db.getUserById(a.user_id);
      return {
        ...a,
        request_type: mapTypeToApi(a.type),
        user_note: a.description || null,
        admin_note: a.rejection_reason || null,
        user: user ? sanitizeUserForAffiliate(user) : null,
        current_verified_customers_count: countDistinctVerifiedCustomers(a.user_id),
        sales_manager_id: a.sales_manager_id || null,
        sales_manager: a.sales_manager_id ? (() => {
          const m = db.getUserById(Number(a.sales_manager_id));
          return m ? {
            id: m.id,
            full_name: [m.first_name, m.last_name].filter(Boolean).join(' ') || m.name || m.mobile,
            sales_manager_code: salesManagerCanonicalCode(m),
            phone: m.mobile,
          } : null;
        })() : null,
      };
    });
}

export async function reviewAffiliateRequest(
  applicationId: number,
  adminId: number,
  decision: 'approved' | 'rejected',
  adminNote?: string | null
) {
  const app = db.affiliateApplications.find(a => a.id === applicationId);
  if (!app) {
    return { ok: false as const, status: 404, code: 'REQUEST_NOT_FOUND', error: 'درخواست مورد نظر یافت نشد.' };
  }
  if (app.status !== 'pending') {
    return { ok: false as const, status: 409, code: 'REQUEST_ALREADY_REVIEWED', error: 'این درخواست قبلاً بررسی شده است.' };
  }

  const user = db.getUserById(app.user_id);
  if (!user || user.deleted_at) {
    return { ok: false as const, status: 404, code: 'USER_NOT_FOUND', error: 'کاربر متقاضی یافت نشد.' };
  }

  const now = new Date().toISOString();
  app.status = decision;
  app.reviewed_by = adminId;
  app.reviewed_at = now;
  app.rejection_reason = adminNote ? String(adminNote).trim() : null;
  app.updated_at = now;

  const requestType: 'agent' | 'manager' = app.type === 'manager_upgrade' ? 'manager' : 'agent';
  let resolvedReason: string | null = app.rejection_reason;

  if (decision === 'approved') {
    if (app.type === 'agent_request') {
      user.affiliate_role = 'agent';
      user.affiliate_approved_at = now;
      ensureAgentReferralCode(user);
      // اتصال خودکار به مدیر فروشی که کد او در فرم درخواست وارد شده بود (بدون بازنویسی تعارض)
      let manager = app.sales_manager_id ? db.getUserById(Number(app.sales_manager_id)) : undefined;
      if ((!manager || !isActiveSalesManager(manager)) && app.sales_manager_code) {
        const lookup = findActiveSalesManagerByCode(app.sales_manager_code, user.id);
        if (lookup.ok) manager = lookup.manager;
      }
      if (manager && manager.id !== user.id && isActiveSalesManager(manager)) {
        if (!user.parent_manager_id || Number(user.parent_manager_id) === Number(manager.id)) {
          user.parent_manager_id = manager.id;
          if (Number(user.agent_referred_by) === Number(manager.id)) {
            user.agent_referred_by = null;
          }
        }
      }
      void pushAgentToOdoo(user);
    } else if (app.type === 'manager_upgrade') {
      user.affiliate_role = 'manager';
      user.affiliate_approved_at = user.affiliate_approved_at || now;
      ensureAgentReferralCode(user);
      ensureSalesManagerCode(user);
      void pushAgentToOdoo(user);
    }
    notifyPartnerRequestApproved({
      userId: user.id,
      applicationId: app.id,
      requestType,
    });
  } else {
    if (app.type === 'agent_request' && user.affiliate_role === 'pending_agent') {
      user.affiliate_role = 'user';
    }
    // اگر دلیل انتخاب‌شده کد استاندارد بود، برچسب فارسی کاربرپسند جایگزین می‌شود
    if (app.rejection_reason && STANDARD_REJECTION_REASONS.some((r) => r.code === app.rejection_reason)) {
      app.rejection_reason = getRejectionLabel(app.rejection_reason);
      resolvedReason = app.rejection_reason;
    }
    notifyPartnerRequestRejected({
      userId: user.id,
      applicationId: app.id,
      requestType,
      reason: resolvedReason,
    });
  }
  user.updated_at = now;
  db.saveToFile();

  return {
    ok: true as const,
    application: {
      ...app,
      request_type: mapTypeToApi(app.type),
      admin_note: app.rejection_reason || null,
    },
    user: sanitizeUserForAffiliate(user),
  };
}

export type AffiliateDirectoryOutcome = 'approved' | 'rejected';

export function listAdminAffiliatesDirectory(filter?: { role?: string; outcome?: string; search?: string }) {
  const rawRole = String(filter?.role || '').trim().toLowerCase();
  const rawOutcome = String(filter?.outcome || '').trim().toLowerCase();
  const search = String(filter?.search || '').trim().toLowerCase();

  let roleFilter: 'agent' | 'manager' | 'pending_agent' | null = null;
  if (rawRole === 'agent') roleFilter = 'agent';
  if (rawRole === 'manager') roleFilter = 'manager';
  if (rawRole === 'pending_agent') roleFilter = 'pending_agent';

  const outcomeFilter: AffiliateDirectoryOutcome | null =
    rawOutcome === 'approved' || rawOutcome === 'rejected' ? (rawOutcome as AffiliateDirectoryOutcome) : null;

  // ردشدگان: کاربرانی که آخرین درخواست بررسی‌شده‌شان rejected است
  const latestReviewedByUser = new Map<number, AffiliateApplication>();
  db.affiliateApplications
    .filter(a => a.status === 'approved' || a.status === 'rejected')
    .forEach(a => {
      const prev = latestReviewedByUser.get(a.user_id);
      if (!prev || new Date(a.reviewed_at || a.created_at).getTime() > new Date(prev.reviewed_at || prev.created_at).getTime()) {
        latestReviewedByUser.set(a.user_id, a);
      }
    });
  const rejectedUserIds = new Set(
    [...latestReviewedByUser.entries()].filter(([, a]) => a.status === 'rejected').map(([uid]) => uid)
  );

  const rows = db.users
    .filter(u => {
      if (u.deleted_at) return false;
      const role = getEffectiveAffiliateRole(u);
      const isAffiliate = role === 'agent' || role === 'manager';
      const isPending = role === 'pending_agent';
      const isRejectedUser = rejectedUserIds.has(u.id);
      if (!isAffiliate && !isPending && !isRejectedUser) return false;

      if (outcomeFilter === 'approved' && !isAffiliate) return false;
      if (outcomeFilter === 'rejected') {
        if (!isRejectedUser) return false;
        if (roleFilter && role !== roleFilter) return false;
      }
      if (outcomeFilter !== 'rejected' && roleFilter && !(role === roleFilter)) return false;

      if (search) {
        const hay = [u.first_name, u.last_name, u.name, u.mobile, u.email, u.referral_code, u.agent_referral_code, u.sales_manager_code, ...(u.legacy_sales_manager_codes || []), u.national_code]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    })
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map(u => {
      const role = getEffectiveAffiliateRole(u);
      const latestReviewed = latestReviewedByUser.get(u.id) || null;
      const latestRejected = (() => {
        if (latestReviewed?.status !== 'rejected') return null;
        return latestReviewed;
      })();
      const applications = db.affiliateApplications.filter(a => a.user_id === u.id).length;
      const parentManager = u.parent_manager_id ? db.getUserById(Number(u.parent_manager_id)) : undefined;
      return {
        ...sanitizeUserForAffiliate(u),
        parent_manager_name: parentManager
          ? ([parentManager.first_name, parentManager.last_name].filter(Boolean).join(' ') || parentManager.name || parentManager.mobile)
          : null,
        outcome: latestRejected ? 'rejected' : 'approved',
        outcome_reason: latestRejected ? latestRejected.rejection_reason || null : null,
        outcome_reviewed_at: latestRejected ? latestRejected.reviewed_at || null : null,
        pending: role === 'pending_agent',
        role_label:
          role === 'manager'
            ? 'مدیر فروش'
            : role === 'agent'
              ? 'نماینده فروش ساده'
              : role === 'pending_agent'
                ? 'در انتظار تایید نمایندگی'
                : 'کاربر عادی (ردشده)',
        applications_count: applications,
        total_referrals: db.affiliateSales.filter(s => s.agent_id === u.id).length,
        pending_referrals: db.affiliateSales.filter(s => s.agent_id === u.id && s.status === 'pending_verification').length,
        verified_customers_count: countDistinctVerifiedCustomers(u.id),
      };
    });

  return rows;
}

export function listAdminReferrals(filter?: { status?: string; agent_id?: number }) {
  const rawStatus = String(filter?.status || '').trim().toLowerCase();
  let statusFilter: AffiliateSaleStatus | null = null;
  if (rawStatus === 'pending' || rawStatus === 'pending_verification') statusFilter = 'pending_verification';
  if (rawStatus === 'verified') statusFilter = 'verified';
  if (rawStatus === 'rejected') statusFilter = 'rejected';

  return db.affiliateSales
    .filter(s => {
      if (statusFilter && s.status !== statusFilter) return false;
      if (filter?.agent_id && s.agent_id !== filter.agent_id) return false;
      return true;
    })
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map(s => {
      const agent = db.getUserById(s.agent_id);
      return {
        ...s,
        verification_status: s.status === 'pending_verification' ? 'pending' : s.status,
        customer_phone: s.customer_mobile,
        sale_amount: s.invoice_amount,
        invoice_ref: s.invoice_number || null,
        agent: agent ? sanitizeUserForAffiliate(agent) : null,
      };
    });
}

export function verifyReferralSale(
  saleId: number,
  adminId: number,
  decision: 'verified' | 'rejected',
  reason?: string | null
) {
  const sale = db.affiliateSales.find(s => s.id === saleId);
  if (!sale) {
    return { ok: false as const, status: 404, code: 'SALE_NOT_FOUND', error: 'رکورد فروش یافت نشد.' };
  }

  const now = new Date().toISOString();
  sale.status = decision;
  sale.verified_by = adminId;
  sale.verified_at = now;
  sale.rejection_reason = decision === 'rejected' && reason ? String(reason).trim() : null;
  sale.updated_at = now;
  db.saveToFile();

  // واریز/برگشت خودکار پورسانت — idempotent و بدون break کردن تایید فروش
  if (decision === 'verified') {
    settleCommissionsForSale(sale);
  } else if (decision === 'rejected') {
    reverseCommissionsForSale(sale);
  }

  return {
    ok: true as const,
    sale: {
      ...sale,
      verification_status: decision,
    },
    agent_verified_customers_count: countDistinctVerifiedCustomers(sale.agent_id),
  };
}

export function createManualAdminSale(input: {
  agent_id: number;
  customer_name: string;
  customer_phone: string;
  product_name: string;
  invoice_amount?: number | null;
  invoice_ref?: string | null;
  receipt_url?: string | null;
  notes?: string | null;
  admin_id: number;
  auto_verify?: boolean;
}) {
  return createReferralSale({
    agent_id: input.agent_id,
    customer_name: input.customer_name,
    customer_phone: input.customer_phone,
    product_name: input.product_name,
    invoice_amount: input.invoice_amount,
    invoice_ref: input.invoice_ref,
    receipt_url: input.receipt_url,
    notes: input.notes,
    created_by: input.admin_id,
    source: 'manual',
    auto_verify: input.auto_verify !== false,
  });
}

export function importCsvSalesForAdmin(csvText: string, adminId: number, autoVerify = true) {
  const parsed = parseCsvSalesText(csvText);
  const created: number[] = [];
  const errors: Array<{ row: number; identifier: string; error: string }> = [];

  parsed.forEach((row, index) => {
    const cleanId = row.agent_identifier.trim();
    const normalizedPhone = normalizeIranMobile(cleanId);
    const agent = db.users.find(
      u =>
        !u.deleted_at &&
        (u.mobile === normalizedPhone ||
          (u.referral_code && !isCollaborationReferralCodeDisabled(u) && u.referral_code.toUpperCase() === cleanId.toUpperCase()) ||
          (u.agent_referral_code && u.agent_referral_code.toUpperCase() === cleanId.toUpperCase()) ||
          matchesManagerCode(u, cleanId) ||
          String(u.id) === cleanId)
    );
    if (!agent) {
      errors.push({ row: index + 1, identifier: cleanId, error: 'نماینده با این کد معرف یا موبایل یافت نشد.' });
      return;
    }
    const res = createReferralSale({
      agent_id: agent.id,
      customer_name: row.customer_name,
      customer_phone: row.customer_phone,
      product_name: row.product_name,
      invoice_amount: row.invoice_amount,
      invoice_ref: row.invoice_ref,
      notes: row.notes,
      created_by: adminId,
      source: 'csv',
      auto_verify: autoVerify,
    });
    if (res.ok) {
      created.push(res.sale.id);
    } else {
      errors.push({ row: index + 1, identifier: cleanId, error: res.error });
    }
  });

  return {
    total_rows: parsed.length,
    imported_count: created.length,
    failed_count: errors.length,
    created_ids: created,
    errors,
  };
}

export function listAllAffiliatesForAdmin() {
  return db.users
    .filter(u => !u.deleted_at && (u.affiliate_role === 'agent' || u.affiliate_role === 'manager' || u.affiliate_role === 'pending_agent'))
    .map(u => {
      const sales = db.affiliateSales.filter(s => s.agent_id === u.id);
      return {
        ...sanitizeUserForAffiliate(u),
        total_referrals: sales.length,
        pending_referrals: sales.filter(s => s.status === 'pending_verification').length,
        verified_customers_count: countDistinctVerifiedCustomers(u.id),
      };
    });
}

function fullNameOf(user: User): string {
  return [user.first_name, user.last_name].filter(Boolean).join(' ').trim() || user.name || user.mobile;
}

function moduleDetailsOf(ids?: string[] | null) {
  const list = Array.isArray(ids) ? ids : [];
  return list.map(id => {
    const mod = (db.erpModules || []).find(m => m.id === id);
    return { id, title: mod?.title || id, price: Number(mod?.price || 0), category: mod?.category || null };
  });
}

function subscriptionProfile(userId: number) {
  const subscriptions = (db.subscriptions || [])
    .filter(s => Number(s.user_id) === Number(userId) && !s.deleted_at)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map(s => {
      const pkg = s.package_id ? db.getPackageById(Number(s.package_id)) : undefined;
      const order = s.order_id ? (db.orders || []).find(o => o.id === s.order_id) : undefined;
      const modules = moduleDetailsOf(s.module_ids);
      const moduleNames = modules.length ? modules.map(m => m.title) : ((pkg?.features || []) as string[]);
      return {
        id: s.id,
        title: s.title || pkg?.name || 'اشتراک کارویتا',
        package_id: s.package_id || null,
        package_name: pkg?.name || null,
        package_price: pkg?.price ?? null,
        package_duration_days: pkg?.duration_days ?? null,
        order_id: s.order_id || null,
        order_number: order?.order_number || null,
        order_amount: order ? Number(order.final_amount ?? order.amount ?? 0) : null,
        order_status: order?.status || null,
        source: s.source || null,
        status: s.status || null,
        is_active: s.is_active ?? null,
        starts_at: s.starts_at || null,
        expires_at: s.expires_at || null,
        usage_limit: s.usage_limit ?? null,
        usage_used: s.usage_used ?? null,
        user_count: s.user_count ?? null,
        billing_period: s.billing_period || null,
        module_ids: Array.isArray(s.module_ids) ? s.module_ids : [],
        module_names: moduleNames,
        modules,
        module_count: moduleNames.length,
        created_at: s.created_at || null,
      };
    });
  const orders = (db.orders || [])
    .filter(o => Number(o.user_id) === Number(userId) && !o.deleted_at)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map(o => {
      const pkg = o.package_id ? db.getPackageById(Number(o.package_id)) : undefined;
      const sub = (db.subscriptions || []).find(x => x.order_id === o.id);
      const modules = moduleDetailsOf(o.module_ids);
      return {
        id: o.id,
        order_number: o.order_number || `#${o.id}`,
        status: o.status || null,
        amount: Number(o.final_amount ?? o.amount ?? 0),
        subtotal: o.subtotal ?? null,
        final_amount: o.final_amount ?? null,
        package_id: o.package_id || null,
        package_name: pkg?.name || null,
        subscription_id: o.subscription_id || sub?.id || null,
        subscription_title: sub?.title || pkg?.name || null,
        subscription_expires_at: sub?.expires_at || null,
        module_ids: Array.isArray(o.module_ids) ? o.module_ids : [],
        module_names: modules.map(m => m.title),
        modules,
        module_count: modules.length,
        user_count: o.user_count ?? null,
        billing_period: o.billing_period || null,
        order_type: o.order_type || null,
        description: o.description || null,
        coupon_code: o.coupon_code || null,
        discount_amount: o.discount_amount ?? null,
        created_at: o.created_at || null,
        updated_at: o.updated_at || null,
      };
    });
  const paidOrders = orders.filter(o => o.status === 'paid');
  const purchasedModuleMap = new Map<string, { id: string; title: string; price: number; category: string | null }>();
  orders.forEach(o => o.modules.forEach(m => purchasedModuleMap.set(m.id, m)));
  subscriptions.forEach(s => s.modules.forEach(m => purchasedModuleMap.set(m.id, m)));
  return {
    subscriptions,
    orders,
    purchased_modules: [...purchasedModuleMap.values()],
    purchased_modules_count: purchasedModuleMap.size,
    paid_orders_count: paidOrders.length,
    paid_orders_total: paidOrders.reduce((sum, o) => sum + Number(o.amount || 0), 0),
    active_subscription: subscriptions.find(s => s.status === 'active') || null,
  };
}

function personSummary(user: User) {
  const company = db.companies.find(c => Number(c.user_id) === user.id && !c.deleted_at) || db.getCompanyByUserId(user.id);
  const subscription = subscriptionProfile(user.id);
  return {
    ...sanitizeUserForAffiliate(user),
    job_title: user.job_title || null,
    referred_by: user.referredBy || null,
    status: user.status || null,
    is_active: user.is_active ?? null,
    company: company ? {
      id: company.id,
      user_id: company.user_id,
      name: company.name || null,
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
      erp_url: company.erp_url || null,
      created_at: company.created_at || null,
      updated_at: company.updated_at || null,
    } : null,
    subscription_summary: {
      active_subscription: subscription.active_subscription,
      subscriptions_count: subscription.subscriptions.length,
      orders_count: subscription.orders.length,
      paid_orders_count: subscription.paid_orders_count,
      paid_orders_total: subscription.paid_orders_total,
      purchased_modules_count: subscription.purchased_modules_count,
      purchased_module_names: subscription.purchased_modules.map(m => m.title),
    },
  };
}

export function getAdminAgentFullProfile(userId: number) {
  const user = db.getUserById(userId);
  if (!user || user.deleted_at) {
    return { ok: false as const, status: 404, code: 'AGENT_NOT_FOUND', error: 'نماینده مورد نظر یافت نشد.' };
  }

  const company = db.companies.find(c => Number(c.user_id) === user.id && !c.deleted_at) || db.getCompanyByUserId(user.id);
  const applications = (db.affiliateApplications || [])
    .filter(a => Number(a.user_id) === user.id)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map(a => ({
      ...a,
      request_type: mapTypeToApi(a.type),
      user_note: a.description || null,
      admin_note: a.rejection_reason || null,
      has_national_id_card: Boolean(a.has_national_id_card || user.national_id_card_path),
      status: a.status,
      created_at: a.created_at,
      reviewed_at: a.reviewed_at || null,
    }));

  const cooperationReferrals = (db.users || [])
    .filter(u => !u.deleted_at && Number(u.referredBy) === user.id)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map(referred => {
      const profile = subscriptionProfile(referred.id);
      return {
        ...personSummary(referred),
        referred_by: referred.referredBy || null,
        subscriptions: profile.subscriptions,
        orders: profile.orders,
        purchased_modules: profile.purchased_modules,
      };
    });

  const directSubordinates = (db.users || [])
    .filter(u => !u.deleted_at && Number(u.parent_manager_id) === user.id && (u.affiliate_role === 'agent' || u.affiliate_role === 'manager'))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map(subordinate => {
      const sales = (db.affiliateSales || []).filter(s => s.agent_id === subordinate.id);
      return {
        ...personSummary(subordinate),
        parent_manager_id: subordinate.parent_manager_id || null,
        sales_count: sales.length,
        verified_customers_count: countDistinctVerifiedCustomers(subordinate.id),
      };
    });

  const affiliateSales = (db.affiliateSales || [])
    .filter(s => Number(s.agent_id) === user.id)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map(s => ({
      ...s,
      verification_status: s.status === 'pending_verification' ? 'pending' : s.status,
      customer_phone: s.customer_mobile,
      sale_amount: s.invoice_amount,
      invoice_ref: s.invoice_number || null,
    }));

  const parentManager = user.parent_manager_id ? db.getUserById(Number(user.parent_manager_id)) : undefined;
  const ownSubscription = subscriptionProfile(user.id);

  return {
    ok: true as const,
    profile: {
      user: {
        ...sanitizeUserForAffiliate(user),
        full_name: fullNameOf(user),
        job_title: user.job_title || null,
        referred_by: user.referredBy || null,
        status: user.status || null,
        is_active: user.is_active ?? null,
        updated_at: user.updated_at || null,
      },
      company: company ? {
        id: company.id,
        user_id: company.user_id,
        name: company.name || null,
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
        erp_url: company.erp_url || null,
        erp_db: company.erp_db || null,
        erp_admin_login: company.erp_admin_login || null,
        erp_provision_error: company.erp_provision_error || null,
        status: company.status || null,
        is_active: company.is_active ?? null,
        created_at: company.created_at || null,
        updated_at: company.updated_at || null,
      } : null,
      applications,
      parent_manager: parentManager ? personSummary(parentManager) : null,
      direct_subordinates: directSubordinates,
      cooperation_referrals: cooperationReferrals,
      affiliate_sales: affiliateSales,
      subscription: ownSubscription,
      counts: {
        applications: applications.length,
        cooperation_referrals: cooperationReferrals.length,
        cooperation_purchased: cooperationReferrals.filter(r => r.subscription_summary.paid_orders_count > 0).length,
        direct_subordinates: directSubordinates.length,
        affiliate_sales: affiliateSales.length,
        verified_affiliate_sales: affiliateSales.filter(s => s.status === 'verified').length,
        pending_affiliate_sales: affiliateSales.filter(s => s.status === 'pending_verification').length,
        distinct_verified_customers: countDistinctVerifiedCustomers(user.id),
        subscriptions: ownSubscription.subscriptions.length,
        orders: ownSubscription.orders.length,
        paid_orders: ownSubscription.paid_orders_count,
        paid_orders_total: ownSubscription.paid_orders_total,
        purchased_modules: ownSubscription.purchased_modules_count,
      },
    },
  };
}
