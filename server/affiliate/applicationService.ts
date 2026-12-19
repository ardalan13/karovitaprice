import { db, AffiliateApplication, AffiliateApplicationType } from '../db';
import { getEffectiveAffiliateRole, normalizeIranMobile, normalizeNationalCode, isValidIranianNationalCode, isCollaborationReferralCodeDisabled } from './authService';
import { countDistinctVerifiedCustomers, getDistinctVerifiedSalesForAgent } from './salesService';
import { findActiveSalesManagerByCode, salesManagerCanonicalCode } from './managerCodeService';
import { getReferredUsers, countReferredPaidOrders } from '../referralService';
import { findNationalCodeConflict, NATIONAL_CODE_TAKEN_MESSAGE } from '../nationalCodeService';
import { STANDARD_REJECTION_REASONS, getRejectionLabel } from './rejectionReasons';

function readableRejectionReason(reason?: string | null): string | null {
  if (!reason) return null;
  return STANDARD_REJECTION_REASONS.some((r) => r.code === reason) ? getRejectionLabel(reason) : reason;
}

const rawMinConfirmedPurchases = Number(process.env.AGENT_REQUEST_MIN_CONFIRMED_PURCHASES ?? 0);
export const MIN_CONFIRMED_PURCHASES_FOR_AGENT = Number.isFinite(rawMinConfirmedPurchases) && rawMinConfirmedPurchases > 0
  ? rawMinConfirmedPurchases
  : 0;

export function mapTypeToApi(type: AffiliateApplicationType): 'BECOME_AGENT' | 'UPGRADE_TO_MANAGER' {
  return type === 'agent_request' ? 'BECOME_AGENT' : 'UPGRADE_TO_MANAGER';
}

export function getMinVerifiedRequired(): number {
  return Math.max(1, Number(db.affiliateSettings?.min_verified_customers_for_manager ?? 1));
}

export interface SubmitAgentRequestInput {
  user_id: number;
  full_name?: string | null;
  phone?: string | null;
  email?: string | null;
  national_code?: string | null;
  national_id_card?: { mime: string; path: string } | null;
  city: string;
  activity_field: string;
  description?: string | null;
  /** کد معرف مدیر فروش (اختیاری) — برای اتصال پس از تایید */
  sales_manager_code?: string | null;
}

export function getAgentApplicationPrefill(userId: number) {
  const user = db.getUserById(userId);
  if (!user) return null;
  return {
    full_name: [user.first_name, user.last_name].filter(Boolean).join(' ') || user.name || '',
    phone: user.mobile || '',
    mobile: user.mobile || '',
    email: user.email || '',
    national_code: user.national_code || '',
    city: user.affiliate_city || '',
    activity_field: user.affiliate_activity || '',
    has_national_id_card: Boolean(user.national_id_card_path),
  };
}

/**
 * گام ۱ چرخه: ارسال درخواست نمایندگی توسط کاربر عادی (user -> pending_agent)
 */
export function submitAgentRequest(
  input: SubmitAgentRequestInput
): { ok: true; application: AffiliateApplication } | { ok: false; status: number; code: string; error: string } {
  const user = db.getUserById(input.user_id);
  if (!user || user.deleted_at) {
    return { ok: false, status: 404, code: 'USER_NOT_FOUND', error: 'کاربر یافت نشد.' };
  }

  const effectiveRole = getEffectiveAffiliateRole(user);
  if (effectiveRole === 'agent' || effectiveRole === 'manager' || effectiveRole === 'admin') {
    return {
      ok: false,
      status: 409,
      code: 'ALREADY_AFFILIATE',
      error: 'شما هم‌اکنون دارای سطح نمایندگی یا مدیریت هستید.',
    };
  }

  const existingPending = db.affiliateApplications.find(
    a => a.user_id === user.id && a.type === 'agent_request' && a.status === 'pending'
  );
  if (existingPending) {
    return {
      ok: false,
      status: 409,
      code: 'PENDING_AGENT_REQUEST_EXISTS',
      error: 'شما هم‌اکنون یک درخواست نمایندگی در انتظار بررسی دارید.',
    };
  }

  const confirmedPurchases = countReferredPaidOrders(user.id);
  if (MIN_CONFIRMED_PURCHASES_FOR_AGENT > 0 && confirmedPurchases < MIN_CONFIRMED_PURCHASES_FOR_AGENT) {
    return {
      ok: false,
      status: 403,
      code: 'INSUFFICIENT_CONFIRMED_PURCHASES',
      error: `برای ثبت درخواست نمایندگی حداقل ${MIN_CONFIRMED_PURCHASES_FOR_AGENT} خرید تاییدشده از معرفی\u200cشده\u200cهای شما نیاز است (تعداد فعلی: ${confirmedPurchases}).`,
    };
  }

  const city = String(input.city || '').trim();
  const activityField = String(input.activity_field || '').trim();
  const description = input.description ? String(input.description).trim() : null;
  const fullName = String(input.full_name || [user.first_name, user.last_name].filter(Boolean).join(' ') || user.name || '').trim();
  const phone = normalizeIranMobile(input.phone || user.mobile || '');

  if (fullName.length < 2) {
    return { ok: false, status: 400, code: 'INVALID_FULL_NAME', error: 'نام و نام خانوادگی الزامی است.' };
  }
  if (city.length < 2) {
    return { ok: false, status: 400, code: 'INVALID_CITY', error: 'نام شهر الزامی است.' };
  }
  if (activityField.length < 2) {
    return { ok: false, status: 400, code: 'INVALID_ACTIVITY_FIELD', error: 'حوزه فعالیت الزامی است.' };
  }

  const email = input.email ? String(input.email).trim().toLowerCase() : (user.email || null);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, status: 400, code: 'INVALID_EMAIL', error: 'ایمیل واردشده معتبر نیست.' };
  }
  if (phone && !/^09\d{9}$/.test(phone)) {
    return { ok: false, status: 400, code: 'INVALID_PHONE', error: 'شماره موبایل معتبر (09XXXXXXXXX) وارد کنید.' };
  }

  const nationalCode = normalizeNationalCode(input.national_code ?? user.national_code ?? undefined);
  if (!isValidIranianNationalCode(nationalCode)) {
    return { ok: false, status: 400, code: 'INVALID_NATIONAL_CODE', error: 'کد ملی معتبر ۱۰ رقمی وارد کنید.' };
  }
  // قید یکتایی کد ملی: هر کد ملی فقط برای یک حساب
  const nationalConflict = findNationalCodeConflict(nationalCode, user.id);
  if (nationalConflict) {
    return { ok: false, status: 409, code: 'NATIONAL_CODE_TAKEN', error: NATIONAL_CODE_TAKEN_MESSAGE };
  }
  if (!input.national_id_card?.path) {
    return { ok: false, status: 400, code: 'NATIONAL_ID_CARD_REQUIRED', error: 'آپلود عکس کارت ملی الزامی است.' };
  }

  // کد معرف مدیر فروش (اختیاری): اگر وارد شده باشد باید متعلق به یک مدیر فروش فعال باشد
  const rawManagerCode = String(input.sales_manager_code || '').trim();
  let salesManagerId: number | null = null;
  if (rawManagerCode) {
    const lookup = findActiveSalesManagerByCode(rawManagerCode, user.id);
    if (!lookup.ok) return { ok: false, status: lookup.status, code: lookup.code, error: lookup.error };
    salesManagerId = lookup.manager.id;
  }

  const now = new Date().toISOString();
  const app: AffiliateApplication = {
    id: db.allocateAffiliateApplicationId(),
    user_id: user.id,
    type: 'agent_request',
    status: 'pending',
    full_name: fullName,
    mobile: phone,
    email,
    national_code: nationalCode,
    national_id_card_mime: input.national_id_card.mime,
    has_national_id_card: true,
    city,
    activity_field: activityField,
    description,
    sales_manager_code: salesManagerId ? (salesManagerCanonicalCode(db.getUserById(salesManagerId)) || rawManagerCode.toUpperCase()) : null,
    sales_manager_id: salesManagerId,
    created_at: now,
    updated_at: now,
  };

  // بروزرسانی اطلاعات تکمیلی روی کاربر و تغییر وضعیت به pending_agent
  if (fullName) {
    const parts = fullName.split(/\s+/);
    user.first_name = parts[0] || fullName;
    user.last_name = parts.slice(1).join(' ') || user.last_name;
    user.name = fullName;
  }
  user.affiliate_role = 'pending_agent';
  user.email = email;
  user.national_code = nationalCode;
  user.national_id_card_path = input.national_id_card!.path;
  user.national_id_card_mime = input.national_id_card!.mime;
  user.affiliate_city = city;
  user.affiliate_activity = activityField;
  user.updated_at = now;

  db.affiliateApplications.push(app);
  db.saveToFile();
  return { ok: true, application: app };
}

/**
 * گام ۴ و ۵ چرخه: ارسال درخواست ارتقا به مدیر فروش توسط نماینده سطح ۱
 * گارد سمت سرور: حداقل ۳ مشتری مجزا با خرید واقعی تاییدشده (verified) -> در غیر این صورت 403 Forbidden
 */
export function submitManagerUpgradeRequest(
  userId: number,
  userNote?: string | null
): { ok: true; application: AffiliateApplication } | { ok: false; status: number; code: string; error: string } {
  const user = db.getUserById(userId);
  if (!user || user.deleted_at) {
    return { ok: false, status: 404, code: 'USER_NOT_FOUND', error: 'کاربر یافت نشد.' };
  }

  const effectiveRole = getEffectiveAffiliateRole(user);
  if (effectiveRole === 'manager' || effectiveRole === 'admin') {
    return { ok: false, status: 409, code: 'ALREADY_MANAGER', error: 'شما هم‌اکنون در سطح مدیر فروش هستید.' };
  }
  if (effectiveRole !== 'agent') {
    return {
      ok: false,
      status: 403,
      code: 'AGENT_ROLE_REQUIRED',
      error: 'تنها نمایندگان تاییدشده (سطح ۱) مجاز به ثبت درخواست ارتقا به مدیر فروش هستند.',
    };
  }

  const existingPending = db.affiliateApplications.find(
    a => a.user_id === user.id && a.type === 'manager_upgrade' && a.status === 'pending'
  );
  if (existingPending) {
    return {
      ok: false,
      status: 409,
      code: 'PENDING_MANAGER_REQUEST_EXISTS',
      error: 'درخواست ارتقا به مدیر فروش شما هم‌اکنون در انتظار بررسی ادمین است.',
    };
  }

  const requiredCount = getMinVerifiedRequired();
  const distinctVerifiedSales = getDistinctVerifiedSalesForAgent(user.id);
  if (distinctVerifiedSales.length < requiredCount) {
    return {
      ok: false,
      status: 403,
      code: 'INSUFFICIENT_VERIFIED_CUSTOMERS',
      error: `برای ارتقا به مدیر فروش حداقل ${requiredCount} مشتری مجزا با خرید واقعی تاییدشده نیاز است (تعداد فعلی شما: ${distinctVerifiedSales.length}).`,
    };
  }

  const evidenceSales = distinctVerifiedSales.slice(0, requiredCount);
  const snapshot = evidenceSales.map(s => ({
    sale_id: s.id,
    customer_name: s.customer_name,
    customer_phone: s.customer_mobile,
    product_name: s.product_name,
    invoice_amount: s.invoice_amount,
    invoice_ref: s.invoice_number || null,
    verified_at: s.verified_at || null,
  }));

  const now = new Date().toISOString();
  const app: AffiliateApplication = {
    id: db.allocateAffiliateApplicationId(),
    user_id: user.id,
    type: 'manager_upgrade',
    status: 'pending',
    full_name: [user.first_name, user.last_name].filter(Boolean).join(' ') || user.name || user.mobile,
    mobile: user.mobile,
    city: user.affiliate_city || null,
    activity_field: user.affiliate_activity || null,
    description: userNote ? String(userNote).trim() : null,
    evidence_sale_ids: evidenceSales.map(s => s.id),
    qualification_snapshot: snapshot,
    verified_customers_count_at_apply: distinctVerifiedSales.length,
    created_at: now,
    updated_at: now,
  };

  db.affiliateApplications.push(app);
  db.saveToFile();
  return { ok: true, application: app };
}

export function listMyApplications(userId: number) {
  return db.affiliateApplications
    .filter(a => a.user_id === userId)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map(a => ({
      ...a,
      request_type: mapTypeToApi(a.type),
      user_note: a.description || null,
      admin_note: readableRejectionReason(a.rejection_reason),
      rejectionReason: readableRejectionReason(a.rejection_reason),
    }));
}

export function getAffiliateDashboardSummary(userId: number) {
  const user = db.getUserById(userId);
  if (!user) return null;

  const effectiveRole = getEffectiveAffiliateRole(user);
  const mySales = db.affiliateSales.filter(s => s.agent_id === userId);
  const verifiedCustomersCount = countDistinctVerifiedCustomers(userId);
  const referredCount = getReferredUsers(userId).length;
  const confirmedPurchasesCount = countReferredPaidOrders(userId);
  const requiredForManager = getMinVerifiedRequired();
  const myApplications = listMyApplications(userId);
  const openAgentRequest = myApplications.find(a => a.type === 'agent_request' && a.status === 'pending') || null;
  const openManagerRequest = myApplications.find(a => a.type === 'manager_upgrade' && a.status === 'pending') || null;
  const latestAgentRequest = myApplications.find(a => a.type === 'agent_request') || null;
  const latestManagerRequest = myApplications.find(a => a.type === 'manager_upgrade') || null;
  const latestRejectedAgentRequest = latestAgentRequest?.status === 'rejected' ? latestAgentRequest : null;
  const latestRejectedManagerRequest = latestManagerRequest?.status === 'rejected' ? latestManagerRequest : null;

  const eligibleForManagerUpgrade =
    effectiveRole === 'agent' &&
    verifiedCustomersCount >= requiredForManager &&
    !openManagerRequest;

  const eligibleForAgentRequest =
    effectiveRole === 'user' &&
    confirmedPurchasesCount >= MIN_CONFIRMED_PURCHASES_FOR_AGENT &&
    !openAgentRequest;

  return {
    effective_role: effectiveRole,
    affiliate_role: user.affiliate_role || 'user',
    referral_code: user.referral_code || null,
    referral_code_active: !isCollaborationReferralCodeDisabled(user),
    sales_manager_code: effectiveRole === 'manager'
      ? (user.agent_referral_code || user.sales_manager_code || null)
      : (user.sales_manager_code || null),
    parent_manager_id: user.parent_manager_id || null,
    referred_count: referredCount,
    progress: {
      total_referrals: mySales.length,
      pending_referrals: mySales.filter(s => s.status === 'pending_verification').length,
      verified_referrals: mySales.filter(s => s.status === 'verified').length,
      rejected_referrals: mySales.filter(s => s.status === 'rejected').length,
      verified_customers_count: verifiedCustomersCount,
      required_for_manager: requiredForManager,
      remaining_for_manager: Math.max(0, requiredForManager - verifiedCustomersCount),
      eligible_for_manager_upgrade: eligibleForManagerUpgrade,
      referred_count: referredCount,
      confirmed_purchases_count: confirmedPurchasesCount,
      required_for_agent: MIN_CONFIRMED_PURCHASES_FOR_AGENT,
      remaining_for_agent: Math.max(0, MIN_CONFIRMED_PURCHASES_FOR_AGENT - confirmedPurchasesCount),
      eligible_for_agent_request: eligibleForAgentRequest,
    },
    open_requests: {
      agent_request: openAgentRequest,
      manager_upgrade: openManagerRequest,
    },
    rejected_requests: {
      agent_request: latestRejectedAgentRequest,
      manager_upgrade: latestRejectedManagerRequest,
    },
    recent_applications: myApplications.slice(0, 5),
  };
}
