import { db, AffiliateApplicationType, AffiliateApplicationStatus, AffiliateSaleStatus } from '../db';
import { getEffectiveAffiliateRole, normalizeIranMobile, sanitizeUserForAffiliate } from './authService';
import { ensureAgentReferralCode } from './hierarchyService';
import { createReferralSale, countDistinctVerifiedCustomers, parseCsvSalesText } from './salesService';
import { mapTypeToApi } from './applicationService';
import { pushAgentToOdoo, getOdooAdapterStatus } from './odooAdapter';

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

  if (decision === 'approved') {
    if (app.type === 'agent_request') {
      user.affiliate_role = 'agent';
      user.affiliate_approved_at = now;
      ensureAgentReferralCode(user);
      void pushAgentToOdoo(user);
    } else if (app.type === 'manager_upgrade') {
      user.affiliate_role = 'manager';
      user.affiliate_approved_at = user.affiliate_approved_at || now;
      ensureAgentReferralCode(user);
      void pushAgentToOdoo(user);
    }
  } else {
    if (app.type === 'agent_request' && user.affiliate_role === 'pending_agent') {
      user.affiliate_role = 'user';
    }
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
          (u.referral_code && u.referral_code.toUpperCase() === cleanId.toUpperCase()) ||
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
